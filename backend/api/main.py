"""FastAPI application for PlyForge with WebSocket NSGA-II streaming, Benchmarks, and PDF export."""

from __future__ import annotations

import asyncio
import io
import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import torch
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sklearn.model_selection import train_test_split

from backend.api.pdf_report import generate_engineering_pdf
from backend.ml.features import FEATURE_COLUMNS
from backend.ml.train_surrogate import _model_space_to_targets
from backend.optimizer.nsga2_engine import (
    OptimizationConfig,
    _build_ply_table,
    _serialize_verified_point,
    get_surrogate_predictor,
    parse_optimization_request,
    run_nsga2,
)
from backend.physics.clt_solver import solve_clt, validate_layup
from backend.physics.materials import E_GLASS_EPOXY, T300_5208, CompositeMaterial, get_material

BACKEND_DIR = Path(__file__).resolve().parents[1]
MODELS_DIR = BACKEND_DIR / "models"
DATA_DIR = BACKEND_DIR / "data"
BENCHMARK_METRICS_PATH = MODELS_DIR / "benchmark_metrics.json"
CASE_STUDIES_CACHE_PATH = MODELS_DIR / "case_studies_cache.json"
PARITY_SAMPLES_CACHE_PATH = MODELS_DIR / "parity_samples_cache.json"

app = FastAPI(
    title="PlyForge API",
    description="AI-based composite laminate inverse generative design platform (RVCE Theme 2).",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "*",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ExportPDFRequest(BaseModel):
    """Flexible payload for PDF report export: full optimization result OR raw layup + loads."""

    solver_mode: str = "exact_clt"
    knee_point: dict[str, Any] | None = None
    abd_matrices: dict[str, list[list[float]]] | None = None
    ply_table: list[dict[str, Any]] | None = None
    baseline_comparison: dict[str, Any] | None = None
    loads: dict[str, float] = Field(default_factory=lambda: {"Nx": 200000.0, "Ny": 0.0, "Nxy": 0.0, "Mx": 0.0, "My": 0.0, "Mxy": 0.0})
    material: dict[str, Any] | str = "T300/5208"
    custom_material: dict[str, Any] | None = None
    layup: list[float] | None = None


def _compute_case_studies() -> list[dict[str, Any]]:
    """Run and cache 3 real benchmark case studies comparing AI NSGA-II vs. Quasi-Isotropic."""
    if CASE_STUDIES_CACHE_PATH.exists():
        with CASE_STUDIES_CACHE_PATH.open("r", encoding="utf-8") as f:
            return json.load(f)

    scenarios = [
        {
            "id": "uniaxial_tension",
            "title": "Uniaxial Tension",
            "description": "Primary axial tensile load along 0° structural axis (T300/5208 Carbon/Epoxy).",
            "config": OptimizationConfig(
                material=T300_5208,
                ply_counts=(8, 16, 32),
                N=(350_000.0, 0.0, 0.0),
                M=(0.0, 0.0, 0.0),
                generations=35,
                pop_size=60,
                seed=101,
            ),
        },
        {
            "id": "pure_shear",
            "title": "Pure Shear",
            "description": "In-plane torsion/shear panel envelope favoring ±45° fiber reinforcement (T300/5208).",
            "config": OptimizationConfig(
                material=T300_5208,
                ply_counts=(8, 16, 32),
                N=(0.0, 0.0, 250_000.0),
                M=(0.0, 0.0, 0.0),
                generations=35,
                pop_size=60,
                seed=202,
            ),
        },
        {
            "id": "combined_biaxial_shear",
            "title": "Combined Bi-Axial + Shear",
            "description": "Multi-axial compression-tension + shear envelope (E-Glass/Epoxy).",
            "config": OptimizationConfig(
                material=E_GLASS_EPOXY,
                ply_counts=(8, 16, 32),
                N=(200_000.0, -75_000.0, 60_000.0),
                M=(0.0, 0.0, 0.0),
                generations=35,
                pop_size=60,
                seed=303,
            ),
        },
    ]

    case_studies: list[dict[str, Any]] = []
    for sc in scenarios:
        res = run_nsga2(sc["config"])
        case_studies.append(
            {
                "id": sc["id"],
                "title": sc["title"],
                "description": sc["description"],
                "material": res.material["name"],
                "solver_mode": res.solver_mode,
                "elapsed_ms": res.elapsed_ms,
                "loads": res.loads,
                "ai_optimal": {
                    "layup_notation": res.knee_point["layup_notation"],
                    "layup": res.knee_point["layup"],
                    "num_plies": res.knee_point["num_plies"],
                    "normalized_weight": res.knee_point["normalized_weight"],
                    "failure_load_capacity_kn_m": res.knee_point["failure_load_capacity_kn_m"],
                    "max_tsai_wu": res.knee_point["max_tsai_wu"],
                    "load_to_weight_ratio_kn_m_per_kg": res.knee_point["load_to_weight_ratio_kn_m_per_kg"],
                },
                "quasi_isotropic": {
                    "layup_notation": res.baseline_comparison["baseline_layup_notation"],
                    "num_plies": res.baseline_comparison["baseline_num_plies"],
                    "normalized_weight": res.baseline_comparison["baseline_normalized_weight"],
                    "failure_load_capacity_kn_m": res.baseline_comparison["baseline_failure_load_capacity_kn_m"],
                    "max_tsai_wu": res.baseline_comparison["baseline_max_tsai_wu"],
                    "load_to_weight_ratio_kn_m_per_kg": res.baseline_comparison["baseline_load_to_weight_ratio_kn_m_per_kg"],
                },
                "deltas": {
                    "weight_savings_pct": res.baseline_comparison["weight_savings_pct"],
                    "failure_load_gain_pct": res.baseline_comparison["failure_load_gain_pct"],
                    "same_ply_qi_failure_load_gain_pct": res.baseline_comparison["same_ply_qi_failure_load_gain_pct"],
                    "load_to_weight_gain_pct": res.baseline_comparison["load_to_weight_gain_pct"],
                },
            }
        )

    CASE_STUDIES_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CASE_STUDIES_CACHE_PATH.open("w", encoding="utf-8") as f:
        json.dump(case_studies, f, indent=2)
    return case_studies


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Health probe endpoint."""
    return {"status": "ok", "service": "PlyForge API"}


@app.get("/api/materials")
def list_materials() -> list[dict[str, Any]]:
    """Return built-in composite material presets."""
    presets = []
    for mat in (T300_5208, E_GLASS_EPOXY):
        presets.append(
            {
                "material_id": mat.material_id,
                "name": mat.name,
                "E1_gpa": round(mat.E1 / 1e9, 3),
                "E2_gpa": round(mat.E2 / 1e9, 3),
                "G12_gpa": round(mat.G12 / 1e9, 3),
                "nu12": mat.nu12,
                "ply_thickness_mm": round(mat.ply_thickness * 1000.0, 4),
                "density_kg_m3": mat.density,
                "Xt_mpa": round(mat.Xt / 1e6, 2),
                "Xc_mpa": round(mat.Xc / 1e6, 2),
                "Yt_mpa": round(mat.Yt / 1e6, 2),
                "Yc_mpa": round(mat.Yc / 1e6, 2),
                "S_mpa": round(mat.S / 1e6, 2),
                "description": mat.description,
            }
        )
    return presets


def _compute_parity_samples(sample_count: int = 150) -> list[dict[str, Any]]:
    """Generate and cache ~150 held-out validation (actual, predicted) parity pairs."""
    if PARITY_SAMPLES_CACHE_PATH.exists():
        with PARITY_SAMPLES_CACHE_PATH.open("r", encoding="utf-8") as f:
            return json.load(f)

    dataset_path = DATA_DIR / "clt_dataset_15k.parquet"
    if not dataset_path.exists():
        return []

    df = pd.read_parquet(dataset_path)
    strat_key = df["material_id"].astype(str) + "_" + df["num_plies"].astype(str)
    _, val_idx = train_test_split(
        np.arange(len(df)),
        test_size=0.20,
        random_state=42,
        stratify=strat_key,
    )
    # Uniformly stride across the 3,000 validation rows for balanced coverage
    stride_positions = np.linspace(0, len(val_idx) - 1, min(sample_count, len(val_idx)), dtype=int)
    sub_df = df.iloc[val_idx[stride_positions]].reset_index(drop=True)

    predictor = get_surrogate_predictor()
    X = sub_df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    X_scaled = predictor.feature_scaler.transform(X).astype(np.float32)
    with torch.no_grad():
        pred_scaled = predictor.model(torch.from_numpy(X_scaled)).numpy()
    pred_phys = _model_space_to_targets(pred_scaled, predictor.target_scaler)

    samples: list[dict[str, Any]] = []
    for idx, row in sub_df.iterrows():
        samples.append(
            {
                "sample_id": int(row["sample_id"]),
                "material": str(row["material_name"]),
                "num_plies": int(row["num_plies"]),
                "actual_capacity_kn_m": round(float(row["failure_load_capacity"]) / 1000.0, 2),
                "predicted_capacity_kn_m": round(float(pred_phys[idx, 0]) / 1000.0, 2),
                "actual_tsai_wu": round(float(row["max_tsai_wu"]), 4),
                "predicted_tsai_wu": round(float(pred_phys[idx, 1]), 4),
            }
        )

    PARITY_SAMPLES_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with PARITY_SAMPLES_CACHE_PATH.open("w", encoding="utf-8") as f:
        json.dump(samples, f, indent=2)
    return samples


@app.get("/api/benchmarks")
def get_benchmarks() -> dict[str, Any]:
    """Serve surrogate validation metrics, speedup measurements, parity pairs, and 3 case studies."""
    if not BENCHMARK_METRICS_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail="benchmark_metrics.json not found. Run backend.ml.train_surrogate first.",
        )

    with BENCHMARK_METRICS_PATH.open("r", encoding="utf-8") as f:
        metrics = json.load(f)

    case_studies = _compute_case_studies()
    parity_samples = _compute_parity_samples(150)
    return {
        **metrics,
        "case_studies": case_studies,
        "parity_samples": parity_samples,
    }


@app.post("/api/export-pdf")
def export_pdf(request: ExportPDFRequest) -> StreamingResponse:
    """Generate and stream a downloadable PDF Engineering Report."""
    payload = request.model_dump()

    # If full pre-computed fields aren't provided, solve exact CLT on the fly from layup + loads
    if payload["knee_point"] is None or payload["abd_matrices"] is None or payload["ply_table"] is None:
        if not payload.get("layup"):
            raise HTTPException(
                status_code=400,
                detail="Provide either full optimization result (knee_point, abd_matrices, ply_table) or a layup.",
            )
        cfg = parse_optimization_request(
            {
                "material": payload["material"] if isinstance(payload["material"], str) else payload["material"].get("name", "T300/5208"),
                "custom_material": payload.get("custom_material"),
                "loads": payload["loads"],
            }
        )
        N_arr = np.asarray(cfg.N, dtype=np.float64)
        M_arr = np.asarray(cfg.M, dtype=np.float64)
        clt_res = solve_clt(payload["layup"], cfg.material, N=N_arr, M=M_arr)
        val_res = validate_layup(payload["layup"], cfg.material)
        payload["knee_point"] = _serialize_verified_point(clt_res, val_res, cfg)
        payload["abd_matrices"] = {
            "A": np.round(clt_res.A, 4).tolist(),
            "B": np.round(clt_res.B, 6).tolist(),
            "D": np.round(clt_res.D, 6).tolist(),
        }
        payload["ply_table"] = _build_ply_table(clt_res, cfg.material)
        payload["material"] = {
            "name": cfg.material.name,
            "E1_gpa": round(cfg.material.E1 / 1e9, 3),
            "E2_gpa": round(cfg.material.E2 / 1e9, 3),
            "G12_gpa": round(cfg.material.G12 / 1e9, 3),
            "nu12": cfg.material.nu12,
        }

    pdf_bytes = generate_engineering_pdf(payload)
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="plyforge_engineering_report.pdf"'},
    )


@app.websocket("/ws/optimize")
async def websocket_optimize(websocket: WebSocket) -> None:
    """Stream live NSGA-II optimization progress every 5 generations and final verified results."""
    await websocket.accept()
    try:
        raw_text = await websocket.receive_text()
        payload = json.loads(raw_text)
        config = parse_optimization_request(payload)

        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

        def _on_progress(event: dict[str, Any]) -> None:
            loop.call_soon_threadsafe(queue.put_nowait, event)

        async def _run_and_signal() -> dict[str, Any]:
            result = await asyncio.to_thread(run_nsga2, config, _on_progress)
            return asdict(result)

        worker_task = asyncio.create_task(_run_and_signal())

        while True:
            if worker_task.done() and queue.empty():
                break
            try:
                msg = await asyncio.wait_for(queue.get(), timeout=0.05)
                if msg is not None:
                    await websocket.send_json(msg)
            except asyncio.TimeoutError:
                continue

        final_result = await worker_task
        await websocket.send_json({"type": "complete", **final_result})
    except WebSocketDisconnect:
        return
    except Exception as exc:
        try:
            await websocket.send_json({"type": "error", "detail": str(exc)})
        except Exception:
            pass
