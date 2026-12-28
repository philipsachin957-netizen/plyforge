"""Synthetic Classical Lamination Theory (CLT) 15,000-sample dataset generator.

Generates symmetric, balanced layups across 8, 16, and 32 plies using {0, +45, -45, 90}
for both T300/5208 Carbon/Epoxy and E-Glass/Epoxy under randomized in-plane load
envelopes (Nx, Ny, Nxy), with trigonometric (sin(theta), cos(theta)) ply encodings.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from backend.ml.features import MAX_PLIES, TRIG_COS_COLS, TRIG_SIN_COLS
from backend.physics.clt_solver import REFERENCE_AREAL_DENSITY_KG_M2, solve_clt_batch, validate_layup
from backend.physics.materials import E_GLASS_EPOXY, T300_5208, CompositeMaterial

PLY_COUNTS = (8, 16, 32)
MATERIALS_TO_SAMPLE: tuple[CompositeMaterial, ...] = (T300_5208, E_GLASS_EPOXY)
DEFAULT_OUTPUT_PATH = Path(__file__).resolve().parents[1] / "data" / "clt_dataset_15k.parquet"


def _max_contiguous_run(angles: np.ndarray) -> int:
    max_run = 1
    run = 1
    for i in range(1, angles.size):
        if angles[i] == angles[i - 1]:
            run += 1
            if run > max_run:
                max_run = run
        else:
            run = 1
    return max_run


def sample_symmetric_balanced_layups(
    count: int,
    num_plies: int,
    rng: np.random.Generator,
    max_contiguous: int = 4,
) -> np.ndarray:
    """Sample `count` unique/diverse symmetric and balanced layups of length `num_plies`."""
    if num_plies % 2 != 0:
        raise ValueError(f"num_plies must be even for symmetry, got {num_plies}.")
    half_n = num_plies // 2
    max_pairs = half_n // 2
    layups = np.empty((count, num_plies), dtype=np.float64)

    idx = 0
    while idx < count:
        n_pairs = int(rng.integers(0, max_pairs + 1))
        n_axis = half_n - 2 * n_pairs
        axis_angles = rng.choice([0.0, 90.0], size=n_axis)
        off_axis = np.tile([45.0, -45.0], n_pairs)
        half_layup = np.concatenate([axis_angles, off_axis])
        rng.shuffle(half_layup)
        full_layup = np.concatenate([half_layup, half_layup[::-1]])

        if _max_contiguous_run(full_layup) <= max_contiguous:
            layups[idx] = full_layup
            idx += 1

    return layups


def sample_load_envelopes(
    count: int,
    rng: np.random.Generator,
    min_norm_nm: float = 40_000.0,
    max_norm_nm: float = 600_000.0,
) -> np.ndarray:
    """Sample randomized in-plane load envelopes (Nx, Ny, Nxy) in N/m."""
    directions = rng.normal(size=(count, 3))
    norms = np.linalg.norm(directions, axis=1, keepdims=True)
    norms = np.where(norms < 1e-12, 1.0, norms)
    unit_dirs = directions / norms

    magnitudes = rng.uniform(min_norm_nm, max_norm_nm, size=(count, 1))
    return unit_dirs * magnitudes


def generate_dataset(
    total_samples: int = 15_000,
    output_path: Path = DEFAULT_OUTPUT_PATH,
    seed: int = 42,
) -> pd.DataFrame:
    """Generate and persist the 15,000-sample synthetic CLT physics dataset."""
    rng = np.random.default_rng(seed)
    buckets = [(mat, n_plies) for mat in MATERIALS_TO_SAMPLE for n_plies in PLY_COUNTS]
    base_count, remainder = divmod(total_samples, len(buckets))

    records: list[pd.DataFrame] = []
    sample_offset = 0

    for b_idx, (material, n_plies) in enumerate(buckets):
        n_samples = base_count + (1 if b_idx < remainder else 0)
        layups = sample_symmetric_balanced_layups(n_samples, n_plies, rng)
        loads = sample_load_envelopes(n_samples, rng)

        max_tw, rf, cap = solve_clt_batch(layups, material, loads)

        rad = np.deg2rad(layups)
        sin_mat = np.zeros((n_samples, MAX_PLIES), dtype=np.float32)
        cos_mat = np.zeros((n_samples, MAX_PLIES), dtype=np.float32)
        sin_mat[:, :n_plies] = np.sin(rad).astype(np.float32)
        cos_mat[:, :n_plies] = np.cos(rad).astype(np.float32)

        areal_density = material.density * (n_plies * material.ply_thickness)
        norm_weight = areal_density / REFERENCE_AREAL_DENSITY_KG_M2

        bucket_data: dict[str, object] = {
            "sample_id": np.arange(sample_offset, sample_offset + n_samples, dtype=np.int64),
            "material_id": np.full(n_samples, material.material_id, dtype=np.int32),
            "material_name": [material.name] * n_samples,
            "num_plies": np.full(n_samples, n_plies, dtype=np.int32),
            "layup_deg": [json.dumps([int(a) for a in row]) for row in layups],
        }
        for p in range(MAX_PLIES):
            bucket_data[TRIG_SIN_COLS[p]] = sin_mat[:, p]
        for p in range(MAX_PLIES):
            bucket_data[TRIG_COS_COLS[p]] = cos_mat[:, p]

        bucket_data["Nx"] = loads[:, 0]
        bucket_data["Ny"] = loads[:, 1]
        bucket_data["Nxy"] = loads[:, 2]
        bucket_data["max_tsai_wu"] = max_tw
        bucket_data["reserve_factor"] = rf
        bucket_data["failure_load_capacity"] = cap
        bucket_data["normalized_weight"] = np.full(n_samples, norm_weight, dtype=np.float64)

        # Spot-check symmetry & balance on the first layup of every bucket
        check = validate_layup(layups[0], material)
        if not check.is_valid:
            raise RuntimeError(f"Generated invalid layup in bucket {(material.name, n_plies)}: {check.violations}")

        records.append(pd.DataFrame(bucket_data))
        sample_offset += n_samples

    df = pd.concat(records, ignore_index=True)
    # Shuffle globally with fixed seed while reassigning clean sequential sample_id
    df = df.sample(frac=1.0, random_state=seed).reset_index(drop=True)
    df["sample_id"] = np.arange(len(df), dtype=np.int64)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(output_path, index=False)
    return df


if __name__ == "__main__":
    df_out = generate_dataset()
    print(f"Generated dataset with shape {df_out.shape} -> {DEFAULT_OUTPUT_PATH}")
    print("Samples per (material, num_plies):")
    print(df_out.groupby(["material_name", "num_plies"]).size())
    print("\nTarget summary:")
    print(df_out[["failure_load_capacity", "max_tsai_wu", "reserve_factor"]].describe())
