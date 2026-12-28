"""Phase 2 tests for NSGA-II Smart Routing, FastAPI endpoints, and PDF generation."""

from __future__ import annotations

import asyncio
import json

import numpy as np
import pytest

from backend.api.main import ExportPDFRequest, export_pdf, get_benchmarks, health_check, list_materials
from backend.api.pdf_report import generate_engineering_pdf
from backend.optimizer.nsga2_engine import OptimizationConfig, parse_optimization_request, run_nsga2
from backend.physics.materials import E_GLASS_EPOXY, T300_5208


def test_smart_routing_surrogate_vs_exact_clt() -> None:
    # 1. Standard preset + zero bending -> pytorch_surrogate
    cfg_surrogate = parse_optimization_request(
        {
            "material": "T300/5208",
            "plies": [8, 16, 32],
            "loads": {"Nx": 250_000, "Ny": -40_000, "Nxy": 20_000, "Mx": 0, "My": 0, "Mxy": 0},
            "generations": 15,
            "pop_size": 30,
        }
    )
    res_surrogate = run_nsga2(cfg_surrogate)
    assert res_surrogate.solver_mode == "pytorch_surrogate"
    assert len(res_surrogate.pareto_front) >= 1
    assert "abd_matrices" in res_surrogate.pareto_front[0]
    assert "ply_table" in res_surrogate.pareto_front[0]
    assert "baseline_comparison" in res_surrogate.pareto_front[0]
    assert np.allclose(res_surrogate.abd_matrices["B"], 0.0, atol=1e-6)
    assert len(res_surrogate.ply_table) == res_surrogate.knee_point["num_plies"]
    assert "weight_savings_pct" in res_surrogate.baseline_comparison

    # 2. Non-zero bending moments -> exact_clt_custom
    cfg_bending = parse_optimization_request(
        {
            "material": "E-Glass/Epoxy",
            "plies": [8, 16],
            "loads": {"Nx": 100_000, "Ny": 0, "Nxy": 0, "Mx": 12.0, "My": 0, "Mxy": 0},
            "generations": 10,
            "pop_size": 24,
        }
    )
    res_bending = run_nsga2(cfg_bending)
    assert res_bending.solver_mode == "exact_clt_custom"
    assert len(res_bending.pareto_front) >= 1

    # 3. Custom material -> exact_clt_custom
    cfg_custom = parse_optimization_request(
        {
            "material": "custom",
            "custom_material": {
                "name": "Custom Carbon IM7",
                "units": "engineering",
                "E1": 165.0,
                "E2": 8.9,
                "G12": 5.2,
                "nu12": 0.31,
                "ply_thickness": 0.13,
                "density": 1580.0,
                "Xt": 2500.0,
                "Xc": 1700.0,
                "Yt": 62.0,
                "Yc": 200.0,
                "S": 92.0,
            },
            "plies": [8, 16],
            "loads": {"Nx": 200_000, "Ny": 0, "Nxy": 0},
            "generations": 10,
            "pop_size": 24,
        }
    )
    res_custom = run_nsga2(cfg_custom)
    assert res_custom.solver_mode == "exact_clt_custom"
    assert res_custom.material["name"] == "Custom Carbon IM7"


def test_benchmarks_and_pdf_generation() -> None:
    assert health_check()["status"] == "ok"
    mats = list_materials()
    assert len(mats) == 2

    bench = get_benchmarks()
    assert bench["validation_metrics"]["overall_r2"] > 0.95
    assert len(bench["case_studies"]) == 3
    assert len(bench["parity_samples"]) == 150
    for cs in bench["case_studies"]:
        assert "ai_optimal" in cs and "quasi_isotropic" in cs and "deltas" in cs

    # Generate PDF directly from optimization result
    res = run_nsga2(
        OptimizationConfig(
            material=T300_5208,
            ply_counts=(8, 16, 32),
            N=(220_000.0, -30_000.0, 25_000.0),
            generations=10,
            pop_size=24,
        )
    )
    pdf_bytes = generate_engineering_pdf(
        {
            "solver_mode": res.solver_mode,
            "knee_point": res.knee_point,
            "abd_matrices": res.abd_matrices,
            "ply_table": res.ply_table,
            "baseline_comparison": res.baseline_comparison,
            "loads": res.loads,
            "material": res.material,
        }
    )
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 2000

    # Also test FastAPI export_pdf with raw layup fallback
    resp = export_pdf(
        ExportPDFRequest(
            layup=[0, 45, -45, 90, 90, -45, 45, 0],
            material="E-Glass/Epoxy",
            loads={"Nx": 120_000.0, "Ny": 0.0, "Nxy": 15_000.0, "Mx": 0.0, "My": 0.0, "Mxy": 0.0},
        )
    )
    assert resp.media_type == "application/pdf"
