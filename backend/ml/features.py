"""Shared trigonometric ply-sequence and load-envelope encoding for PlyForge ML."""

from __future__ import annotations

from typing import Sequence

import numpy as np

MAX_PLIES = 32
TRIG_SIN_COLS = [f"sin_theta_{i}" for i in range(MAX_PLIES)]
TRIG_COS_COLS = [f"cos_theta_{i}" for i in range(MAX_PLIES)]
FEATURE_COLUMNS = TRIG_SIN_COLS + TRIG_COS_COLS + ["num_plies", "Nx", "Ny", "Nxy", "material_id"]
TARGET_COLUMNS = ["failure_load_capacity", "max_tsai_wu"]


def encode_layup_trigonometric(
    layup_deg: Sequence[float] | np.ndarray,
    max_plies: int = MAX_PLIES,
) -> tuple[np.ndarray, np.ndarray]:
    """Encode a ply angle sequence (degrees) into padded (sin(theta), cos(theta)) vectors.

    Active ply slots [0, num_plies) lie on the unit circle (sin^2 + cos^2 = 1);
    unused padding slots [num_plies, max_plies) are zero-filled (0.0, 0.0).
    """
    angles = np.asarray(layup_deg, dtype=np.float64)
    if angles.ndim != 1 or angles.size == 0 or angles.size > max_plies:
        raise ValueError(f"Expected 1..{max_plies} plies, got shape {angles.shape}.")

    sin_vec = np.zeros(max_plies, dtype=np.float32)
    cos_vec = np.zeros(max_plies, dtype=np.float32)

    rad = np.deg2rad(angles)
    n = angles.size
    sin_vec[:n] = np.sin(rad).astype(np.float32)
    cos_vec[:n] = np.cos(rad).astype(np.float32)
    return sin_vec, cos_vec


def build_feature_vector(
    layup_deg: Sequence[float] | np.ndarray,
    N: Sequence[float] | np.ndarray,
    material_id: int,
) -> np.ndarray:
    """Build the 69-dim raw feature vector matching FEATURE_COLUMNS for a single laminate."""
    sin_vec, cos_vec = encode_layup_trigonometric(layup_deg)
    n_plies = float(len(layup_deg))
    N_arr = np.asarray(N, dtype=np.float64)
    if N_arr.shape != (3,):
        raise ValueError(f"Load vector N must have shape (3,), got {N_arr.shape}.")

    return np.concatenate(
        [
            sin_vec.astype(np.float64),
            cos_vec.astype(np.float64),
            np.array([n_plies, N_arr[0], N_arr[1], N_arr[2], float(material_id)], dtype=np.float64),
        ]
    )


def build_feature_batch(
    layups_deg: Sequence[Sequence[float]],
    N_batch: np.ndarray,
    material_ids: Sequence[int] | np.ndarray,
) -> np.ndarray:
    """Vectorized feature matrix builder of shape (B, 69) for batch inference."""
    batch_size = len(layups_deg)
    features = np.zeros((batch_size, len(FEATURE_COLUMNS)), dtype=np.float64)
    N_arr = np.asarray(N_batch, dtype=np.float64)
    mat_arr = np.asarray(material_ids, dtype=np.float64)

    for idx, layup in enumerate(layups_deg):
        n = len(layup)
        rad = np.deg2rad(np.asarray(layup, dtype=np.float64))
        features[idx, :n] = np.sin(rad)
        features[idx, MAX_PLIES : MAX_PLIES + n] = np.cos(rad)
        features[idx, 2 * MAX_PLIES] = float(n)

    features[:, 2 * MAX_PLIES + 1 : 2 * MAX_PLIES + 4] = N_arr
    features[:, 2 * MAX_PLIES + 4] = mat_arr
    return features
