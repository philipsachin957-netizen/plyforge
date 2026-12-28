"""Phase 1 unit & integration tests for PlyForge physics, dataset, and PyTorch surrogate."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
import torch

from backend.ml.features import FEATURE_COLUMNS, MAX_PLIES, build_feature_vector
from backend.ml.train_surrogate import CompositeSurrogateMLP, _model_space_to_targets
from backend.physics.clt_solver import (
    compute_abd_matrices,
    solve_clt,
    solve_clt_batch,
    validate_layup,
)
from backend.physics.materials import (
    E_GLASS_EPOXY,
    T300_5208,
    CompositeMaterial,
    create_custom_material,
    get_material,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_builtin_materials_and_custom_dataclass() -> None:
    assert np.isclose(T300_5208.E1, 181.0e9)
    assert np.isclose(T300_5208.E2, 10.3e9)
    assert np.isclose(T300_5208.G12, 7.17e9)
    assert np.isclose(T300_5208.nu12, 0.28)

    assert np.isclose(E_GLASS_EPOXY.E1, 38.6e9)
    assert np.isclose(E_GLASS_EPOXY.E2, 8.27e9)
    assert np.isclose(E_GLASS_EPOXY.G12, 4.14e9)
    assert np.isclose(E_GLASS_EPOXY.nu12, 0.26)

    assert get_material("T300/5208") == T300_5208
    assert get_material(1) == E_GLASS_EPOXY

    custom = create_custom_material(
        name="IM7/8552",
        E1=165.0e9,
        E2=8.9e9,
        G12=5.2e9,
        nu12=0.31,
        ply_thickness=0.131e-3,
        density=1580.0,
        Xt=2500.0e6,
        Xc=1700.0e6,
        Yt=62.0e6,
        Yc=200.0e6,
        S=92.0e6,
    )
    assert isinstance(custom, CompositeMaterial)
    assert custom.nu21 == pytest.approx(0.31 * (8.9e9 / 165.0e9))

    with pytest.raises(ValueError):
        CompositeMaterial.from_engineering_units(
            name="Bad",
            E1_gpa=-10.0,
            E2_gpa=10.0,
            G12_gpa=5.0,
            nu12=0.3,
            ply_thickness_mm=0.125,
            density_kg_m3=1600.0,
            Xt_mpa=1000.0,
            Xc_mpa=1000.0,
            Yt_mpa=40.0,
            Yc_mpa=200.0,
            S_mpa=60.0,
        )


@pytest.mark.parametrize(
    "layup",
    [
        [0, 45, -45, 90, 90, -45, 45, 0],
        [0, 90, 45, -45, 0, 90, 45, -45, -45, 45, 90, 0, -45, 45, 90, 0],
        [45, -45, 0, 90] * 4 + [90, 0, -45, 45] * 4,
    ],
)
def test_symmetric_laminate_has_zero_B_matrix(layup: list[int]) -> None:
    for mat in (T300_5208, E_GLASS_EPOXY):
        _, _, A, B, _ = compute_abd_matrices(layup, mat)
        assert np.allclose(B, 0.0, atol=1e-9)
        assert np.isclose(A[0, 2], 0.0, atol=1e-6)
        assert np.isclose(A[1, 2], 0.0, atol=1e-6)
        validation = validate_layup(layup, mat)
        assert validation.is_symmetric
        assert validation.is_balanced
        assert validation.is_valid


def test_tsai_wu_reserve_factor_exactness_with_bending() -> None:
    layup = [0, 45, -45, 90, 90, -45, 45, 0]
    N = np.array([180_000.0, -40_000.0, 25_000.0])
    M = np.array([15.0, -5.0, 4.0])
    res = solve_clt(layup, T300_5208, N=N, M=M)

    # Scaling both N and M by the Reserve Factor must drive max_tsai_wu to exactly 1.0
    res_at_fpf = solve_clt(layup, T300_5208, N=res.reserve_factor * N, M=res.reserve_factor * M)
    assert res_at_fpf.max_tsai_wu == pytest.approx(1.0, rel=1e-6, abs=1e-6)
    assert res_at_fpf.reserve_factor == pytest.approx(1.0, rel=1e-6, abs=1e-6)

    # Batch solver matches single solver
    mtw, rf, cap = solve_clt_batch(np.array([layup]), T300_5208, N[None, :], M[None, :])
    assert mtw[0] == pytest.approx(res.max_tsai_wu, rel=1e-9)
    assert rf[0] == pytest.approx(res.reserve_factor, rel=1e-9)
    assert cap[0] == pytest.approx(res.failure_load_capacity, rel=1e-9)


def test_layup_validator_catches_violations() -> None:
    asym = [0, 45, -45, 90, 0, 45, -45, 90]
    res_asym = validate_layup(asym, T300_5208)
    assert not res_asym.is_symmetric
    assert not res_asym.is_valid

    unbalanced = [0, 45, 45, 90, 90, 45, 45, 0]
    res_unbal = validate_layup(unbalanced, T300_5208)
    assert res_unbal.is_symmetric
    assert not res_unbal.is_balanced
    assert not res_unbal.is_valid

    too_contiguous = [0, 0, 0, 0, 0, 45, -45, 90, 90, -45, 45, 0, 0, 0, 0, 0]
    res_contig = validate_layup(too_contiguous, T300_5208, max_contiguous=4)
    assert res_contig.is_symmetric
    assert res_contig.is_balanced
    assert not res_contig.respects_max_contiguous
    assert res_contig.max_contiguous_found == 5
    assert not res_contig.is_valid


def test_dataset_and_surrogate_artifacts_and_r2() -> None:
    dataset_path = BACKEND_DIR / "data" / "clt_dataset_15k.parquet"
    model_path = BACKEND_DIR / "models" / "mlp_surrogate.pt"
    scaler_path = BACKEND_DIR / "models" / "scaler.pkl"
    metrics_path = BACKEND_DIR / "models" / "benchmark_metrics.json"

    assert dataset_path.exists(), "15k dataset parquet must exist"
    df = pd.read_parquet(dataset_path)
    assert len(df) == 15_000
    assert set(df["num_plies"].unique()) == {8, 16, 32}
    assert set(df["material_id"].unique()) == {0, 1}

    # Check trigonometric unit circle on active plies and 0 padding on inactive plies
    sample_8 = df[df["num_plies"] == 8].iloc[0]
    for p in range(8):
        assert sample_8[f"sin_theta_{p}"] ** 2 + sample_8[f"cos_theta_{p}"] ** 2 == pytest.approx(1.0, abs=1e-5)
    for p in range(8, MAX_PLIES):
        assert sample_8[f"sin_theta_{p}"] == 0.0
        assert sample_8[f"cos_theta_{p}"] == 0.0

    assert model_path.exists()
    assert scaler_path.exists()
    assert metrics_path.exists()

    with metrics_path.open("r", encoding="utf-8") as f:
        metrics = json.load(f)

    val_metrics = metrics["validation_metrics"]
    assert val_metrics["failure_load_capacity_r2"] > 0.95
    assert val_metrics["max_tsai_wu_r2"] > 0.95
    assert val_metrics["overall_r2"] > 0.95

    # Verify model + scaler round-trip inference
    ckpt = torch.load(model_path, map_location="cpu", weights_only=True)
    bundle = joblib.load(scaler_path)
    feat_scaler = bundle["feature_scaler"]
    targ_scaler = bundle["target_scaler"]

    model = CompositeSurrogateMLP(
        input_dim=ckpt["input_dim"],
        hidden_dim=ckpt["hidden_dim"],
        num_blocks=ckpt["num_blocks"],
        dropout=ckpt["dropout"],
        feat_mean=feat_scaler.mean_,
        feat_scale=feat_scaler.scale_,
    )
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    layup = [0, 45, -45, 90, 90, -45, 45, 0]
    N = np.array([200_000.0, -50_000.0, 30_000.0])
    x = build_feature_vector(layup, N, material_id=T300_5208.material_id)[None, :]
    assert x.shape == (1, len(FEATURE_COLUMNS))
    x_scaled = feat_scaler.transform(x).astype(np.float32)
    with torch.no_grad():
        pred_scaled = model(torch.from_numpy(x_scaled)).numpy()
    pred = _model_space_to_targets(pred_scaled, targ_scaler)[0]
    assert np.isfinite(pred[0]) and pred[0] > 0.0
    assert np.isfinite(pred[1])
