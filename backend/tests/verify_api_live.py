"""End-to-end live Uvicorn HTTP + WebSocket verification script for PlyForge Phase 2."""

from __future__ import annotations

import asyncio
import json
import socket
import threading
import time

import requests
import uvicorn
import websockets

from backend.api.main import app


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


async def _probe_endpoints(port: int) -> None:
    base_http = f"http://127.0.0.1:{port}"
    base_ws = f"ws://127.0.0.1:{port}"

    # Wait for server readiness
    for _ in range(40):
        try:
            r = requests.get(f"{base_http}/api/health", timeout=1.0)
            if r.status_code == 200:
                break
        except Exception:
            await asyncio.sleep(0.1)
    else:
        raise RuntimeError("Uvicorn server did not become ready in time.")

    # 1. GET /api/materials & GET /api/benchmarks
    mats = requests.get(f"{base_http}/api/materials", timeout=5.0)
    assert mats.status_code == 200 and len(mats.json()) == 2

    bench = requests.get(f"{base_http}/api/benchmarks", timeout=30.0)
    assert bench.status_code == 200
    bench_json = bench.json()
    assert bench_json["validation_metrics"]["overall_r2"] > 0.95
    assert len(bench_json["case_studies"]) == 3
    assert len(bench_json["parity_samples"]) == 150
    print(f"[GET /api/benchmarks] OK — R2={bench_json['validation_metrics']['overall_r2']}, case_studies={len(bench_json['case_studies'])}, parity_samples={len(bench_json['parity_samples'])}")

    # 2. WS /ws/optimize (Surrogate mode)
    progress_msgs: list[dict] = []
    complete_msg: dict | None = None
    async with websockets.connect(f"{base_ws}/ws/optimize") as ws:
        await ws.send(
            json.dumps(
                {
                    "material": "T300/5208",
                    "plies": [8, 16, 32],
                    "loads": {"Nx": 260000, "Ny": -40000, "Nxy": 30000, "Mx": 0, "My": 0, "Mxy": 0},
                    "constraints": {"symmetric": True, "balanced": True, "max_contiguous": 4},
                    "generations": 20,
                    "pop_size": 40,
                }
            )
        )
        while True:
            raw = await ws.recv()
            msg = json.loads(raw)
            if msg["type"] == "progress":
                progress_msgs.append(msg)
            elif msg["type"] == "complete":
                complete_msg = msg
                break
            elif msg["type"] == "error":
                raise RuntimeError(f"WebSocket error: {msg}")

    assert complete_msg is not None
    assert complete_msg["solver_mode"] == "pytorch_surrogate"
    assert len(progress_msgs) >= 4
    print(
        f"[WS /ws/optimize surrogate] OK — progress_frames={len(progress_msgs)}, "
        f"pareto_pts={len(complete_msg['pareto_front'])}, "
        f"knee={complete_msg['knee_point']['layup_notation']}, "
        f"weight_savings={complete_msg['baseline_comparison']['weight_savings_pct']}%"
    )

    # 3. WS /ws/optimize (Smart Routing -> exact_clt_custom with bending moments)
    async with websockets.connect(f"{base_ws}/ws/optimize") as ws:
        await ws.send(
            json.dumps(
                {
                    "material": "E-Glass/Epoxy",
                    "plies": [8, 16],
                    "loads": {"Nx": 120000, "Ny": 0, "Nxy": 0, "Mx": 12.5, "My": 0, "Mxy": 0},
                    "generations": 10,
                    "pop_size": 24,
                }
            )
        )
        final_custom = None
        while True:
            msg = json.loads(await ws.recv())
            if msg["type"] == "complete":
                final_custom = msg
                break
            elif msg["type"] == "error":
                raise RuntimeError(f"WebSocket error: {msg}")
    assert final_custom is not None
    assert final_custom["solver_mode"] == "exact_clt_custom"
    print(f"[WS /ws/optimize custom/bending] OK — solver_mode={final_custom['solver_mode']}")

    # 4. POST /api/export-pdf
    pdf_resp = requests.post(f"{base_http}/api/export-pdf", json=complete_msg, timeout=15.0)
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF-")
    print(f"[POST /api/export-pdf] OK — {len(pdf_resp.content)} bytes generated")


def main() -> None:
    port = _find_free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        asyncio.run(_probe_endpoints(port))
    finally:
        server.should_exit = True
        thread.join(timeout=5.0)


if __name__ == "__main__":
    main()
