"""Train and benchmark the PyTorch MLP surrogate model for CLT laminate properties.

Outputs:
- backend/models/mlp_surrogate.pt
- backend/models/scaler.pkl
- backend/models/benchmark_metrics.json
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from torch.utils.data import DataLoader, TensorDataset

from backend.ml.features import FEATURE_COLUMNS, MAX_PLIES, TARGET_COLUMNS
from backend.physics.clt_solver import solve_clt, solve_clt_batch
from backend.physics.materials import E_GLASS_EPOXY, T300_5208

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_DATASET_PATH = BACKEND_DIR / "data" / "clt_dataset_15k.parquet"
DEFAULT_MODELS_DIR = BACKEND_DIR / "models"


class ResidualBlock(nn.Module):
    """Pre-norm residual MLP block with SiLU activation."""

    def __init__(self, hidden_dim: int, dropout: float = 0.05) -> None:
        super().__init__()
        self.block = nn.Sequential(
            nn.LayerNorm(hidden_dim),
            nn.Linear(hidden_dim, hidden_dim),
            nn.SiLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_dim, hidden_dim),
            nn.SiLU(),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x + self.block(x)


class CompositeSurrogateMLP(nn.Module):
    """PyTorch MLP surrogate predicting [failure_load_capacity, max_tsai_wu].

    Accepts standardized 69-dim inputs (sin/cos ply sequence, num_plies, Nx, Ny, Nxy, material_id).
    Derives normalized load direction & ply trigonometric aggregations internally from the raw
    input features (via registered unscaling buffers) so the model respects load-direction and
    ply-count structure without changing the 69-feature external interface.
    """

    def __init__(
        self,
        input_dim: int = len(FEATURE_COLUMNS),
        hidden_dim: int = 256,
        num_blocks: int = 3,
        dropout: float = 0.05,
        feat_mean: np.ndarray | None = None,
        feat_scale: np.ndarray | None = None,
    ) -> None:
        super().__init__()
        self.input_dim = input_dim
        self.hidden_dim = hidden_dim
        self.num_blocks = num_blocks

        mean_arr = np.zeros(input_dim, dtype=np.float32) if feat_mean is None else feat_mean.astype(np.float32)
        scale_arr = np.ones(input_dim, dtype=np.float32) if feat_scale is None else feat_scale.astype(np.float32)
        self.register_buffer("feat_mean", torch.from_numpy(mean_arr))
        self.register_buffer("feat_scale", torch.from_numpy(scale_arr))

        # 69 standardized raw features + 11 physics-invariant derived features = 80 dims
        # Derived: [load_dir_x, load_dir_y, load_dir_xy, log_load_norm,
        #           mean_sin, mean_cos, V1(cos2), V2(sin2), V3(cos4), V4(sin4), ply_ratio]
        augmented_dim = input_dim + 11
        self.input_proj = nn.Sequential(
            nn.Linear(augmented_dim, hidden_dim),
            nn.SiLU(),
        )
        self.blocks = nn.ModuleList([ResidualBlock(hidden_dim, dropout=dropout) for _ in range(num_blocks)])
        self.head = nn.Sequential(
            nn.LayerNorm(hidden_dim),
            nn.Linear(hidden_dim, hidden_dim // 2),
            nn.SiLU(),
            nn.Linear(hidden_dim // 2, len(TARGET_COLUMNS)),
        )

    def _augment_features(self, x_scaled: torch.Tensor) -> torch.Tensor:
        raw = x_scaled * self.feat_scale + self.feat_mean
        sin_seq = raw[:, :MAX_PLIES]
        cos_seq = raw[:, MAX_PLIES : 2 * MAX_PLIES]
        num_plies = torch.clamp(raw[:, 2 * MAX_PLIES], min=1.0)
        loads = raw[:, 2 * MAX_PLIES + 1 : 2 * MAX_PLIES + 4]

        load_norm = torch.linalg.norm(loads, dim=1, keepdim=True).clamp(min=1.0)
        load_dir = loads / load_norm
        log_load_norm = (torch.log(load_norm) - 12.5) / 1.5  # centered around ~270 kN/m

        # Exact Tsai-Pagano lamination parameters derived from sin(theta), cos(theta)
        cos2_seq = cos_seq * cos_seq - sin_seq * sin_seq
        sin2_seq = 2.0 * sin_seq * cos_seq
        cos4_seq = cos2_seq * cos2_seq - sin2_seq * sin2_seq
        sin4_seq = 2.0 * sin2_seq * cos2_seq
        denom = num_plies.unsqueeze(1)
        mean_sin = sin_seq.sum(dim=1, keepdim=True) / denom
        mean_cos = cos_seq.sum(dim=1, keepdim=True) / denom
        v1_cos2 = cos2_seq.sum(dim=1, keepdim=True) / denom
        v2_sin2 = sin2_seq.sum(dim=1, keepdim=True) / denom
        v3_cos4 = cos4_seq.sum(dim=1, keepdim=True) / denom
        v4_sin4 = sin4_seq.sum(dim=1, keepdim=True) / denom
        ply_ratio = denom / float(MAX_PLIES)

        return torch.cat(
            [
                x_scaled,
                load_dir,
                log_load_norm,
                mean_sin,
                mean_cos,
                v1_cos2,
                v2_sin2,
                v3_cos4,
                v4_sin4,
                ply_ratio,
            ],
            dim=1,
        )

    def forward(self, x_scaled: torch.Tensor) -> torch.Tensor:
        aug = self._augment_features(x_scaled)
        h = self.input_proj(aug)
        for block in self.blocks:
            h = block(h)
        return self.head(h)


def _targets_to_model_space(y: np.ndarray) -> np.ndarray:
    """Transform [failure_load_capacity, max_tsai_wu] into smooth log/asinh training space."""
    cap = np.log(np.clip(y[:, 0], 1.0, None))
    tw = np.arcsinh(y[:, 1])
    return np.column_stack([cap, tw]).astype(np.float32)


def _model_space_to_targets(y_trans: np.ndarray, target_scaler: StandardScaler) -> np.ndarray:
    """Invert standardization and log/asinh transform back to physical units."""
    unscaled = target_scaler.inverse_transform(y_trans)
    cap = np.exp(np.clip(unscaled[:, 0], 0.0, 22.0))
    tw = np.sinh(np.clip(unscaled[:, 1], -10.0, 10.0))
    return np.column_stack([cap, tw])


def train_and_evaluate(
    dataset_path: Path = DEFAULT_DATASET_PATH,
    models_dir: Path = DEFAULT_MODELS_DIR,
    epochs: int = 140,
    batch_size: int = 256,
    learning_rate: float = 2e-3,
    seed: int = 42,
) -> dict[str, Any]:
    """Train the PyTorch MLP surrogate, save artifacts, and benchmark against exact CLT."""
    torch.manual_seed(seed)
    np.random.seed(seed)

    df = pd.read_parquet(dataset_path)
    X = df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y = df[TARGET_COLUMNS].to_numpy(dtype=np.float64)

    indices = np.arange(len(df))
    strat_key = df["material_id"].astype(str) + "_" + df["num_plies"].astype(str)
    train_idx, val_idx = train_test_split(
        indices,
        test_size=0.20,
        random_state=seed,
        stratify=strat_key,
    )

    X_train, X_val = X[train_idx], X[val_idx]
    y_train, y_val = y[train_idx], y[val_idx]

    feature_scaler = StandardScaler()
    X_train_scaled = feature_scaler.fit_transform(X_train).astype(np.float32)
    X_val_scaled = feature_scaler.transform(X_val).astype(np.float32)

    y_train_trans = _targets_to_model_space(y_train)
    y_val_trans = _targets_to_model_space(y_val)
    target_scaler = StandardScaler()
    y_train_scaled = target_scaler.fit_transform(y_train_trans).astype(np.float32)
    y_val_scaled = target_scaler.transform(y_val_trans).astype(np.float32)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = CompositeSurrogateMLP(
        input_dim=X.shape[1],
        hidden_dim=256,
        num_blocks=4,
        dropout=0.0,
        feat_mean=feature_scaler.mean_,
        feat_scale=feature_scaler.scale_,
    ).to(device)

    train_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_train_scaled), torch.from_numpy(y_train_scaled)),
        batch_size=batch_size,
        shuffle=True,
    )

    optimizer = torch.optim.AdamW(model.parameters(), lr=learning_rate, weight_decay=1e-5)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs, eta_min=1e-5)
    loss_fn = nn.SmoothL1Loss(beta=0.05)

    t_mean = torch.tensor(target_scaler.mean_, dtype=torch.float32, device=device)
    t_scale = torch.tensor(target_scaler.scale_, dtype=torch.float32, device=device)
    cap_scale = float(np.std(y_train[:, 0]))
    tw_scale = float(np.std(y_train[:, 1]))

    best_score = -float("inf")
    best_state: dict[str, torch.Tensor] | None = None
    train_start = time.perf_counter()

    X_val_tensor = torch.from_numpy(X_val_scaled).to(device)

    def _compute_loss(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        trans_loss = loss_fn(pred, target)
        pred_unscaled = pred * t_scale + t_mean
        true_unscaled = target * t_scale + t_mean
        pred_cap = torch.exp(torch.clamp(pred_unscaled[:, 0], 0.0, 20.0))
        true_cap = torch.exp(true_unscaled[:, 0])
        pred_tw = torch.sinh(torch.clamp(pred_unscaled[:, 1], -8.0, 8.0))
        true_tw = torch.sinh(true_unscaled[:, 1])
        phys_loss = (
            nn.functional.smooth_l1_loss(pred_cap / cap_scale, true_cap / cap_scale, beta=0.05)
            + nn.functional.smooth_l1_loss(pred_tw / tw_scale, true_tw / tw_scale, beta=0.05)
        )
        return trans_loss + 0.35 * phys_loss

    for epoch in range(epochs):
        model.train()
        for xb, yb in train_loader:
            xb = xb.to(device)
            yb = yb.to(device)
            optimizer.zero_grad()
            pred = model(xb)
            loss = _compute_loss(pred, yb)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
            optimizer.step()

        scheduler.step()

        model.eval()
        with torch.no_grad():
            val_pred_scaled_np = model(X_val_tensor).cpu().numpy()
            val_pred_phys = _model_space_to_targets(val_pred_scaled_np, target_scaler)
            val_score = float(
                0.5 * (r2_score(y_val[:, 0], val_pred_phys[:, 0]) + r2_score(y_val[:, 1], val_pred_phys[:, 1]))
            )
            if val_score > best_score:
                best_score = val_score
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}

    train_seconds = time.perf_counter() - train_start
    assert best_state is not None
    model.load_state_dict(best_state)
    model.eval()

    with torch.no_grad():
        val_pred_scaled_np = model(X_val_tensor).cpu().numpy()
    y_val_pred = _model_space_to_targets(val_pred_scaled_np, target_scaler)

    cap_r2 = float(r2_score(y_val[:, 0], y_val_pred[:, 0]))
    cap_mae = float(mean_absolute_error(y_val[:, 0], y_val_pred[:, 0]))
    tw_r2 = float(r2_score(y_val[:, 1], y_val_pred[:, 1]))
    tw_mae = float(mean_absolute_error(y_val[:, 1], y_val_pred[:, 1]))
    overall_r2 = float(0.5 * (cap_r2 + tw_r2))

    # Save model checkpoint & scaler artifact
    models_dir.mkdir(parents=True, exist_ok=True)
    model_path = models_dir / "mlp_surrogate.pt"
    scaler_path = models_dir / "scaler.pkl"
    metrics_path = models_dir / "benchmark_metrics.json"

    torch.save(
        {
            "model_state_dict": best_state,
            "input_dim": X.shape[1],
            "hidden_dim": 256,
            "num_blocks": 4,
            "dropout": 0.0,
            "feature_columns": FEATURE_COLUMNS,
            "target_columns": TARGET_COLUMNS,
            "target_transform": "log_cap_asinh_tw",
        },
        model_path,
    )
    joblib.dump(
        {
            "feature_scaler": feature_scaler,
            "target_scaler": target_scaler,
            "feature_columns": FEATURE_COLUMNS,
            "target_columns": TARGET_COLUMNS,
            "target_transform": "log_cap_asinh_tw",
        },
        scaler_path,
    )

    # Benchmark per 1,000 evaluations: Exact CLT vs PyTorch MLP (CPU inference for fair comparison)
    bench_size = 1000
    val_df = df.iloc[val_idx].reset_index(drop=True).iloc[:bench_size]
    bench_layups = [json.loads(s) for s in val_df["layup_deg"].tolist()]
    bench_loads = val_df[["Nx", "Ny", "Nxy"]].to_numpy(dtype=np.float64)
    bench_mats = [T300_5208 if mid == 0 else E_GLASS_EPOXY for mid in val_df["material_id"].to_numpy()]

    # 1. Exact CLT sequential (design-by-design, typical optimization loop)
    t0 = time.perf_counter()
    for i in range(bench_size):
        solve_clt(bench_layups[i], bench_mats[i], N=bench_loads[i])
    clt_seq_ms = (time.perf_counter() - t0) * 1000.0

    # 2. Exact CLT vectorized batch (grouped by material & ply count)
    t0 = time.perf_counter()
    for mid, mat in ((0, T300_5208), (1, E_GLASS_EPOXY)):
        for n_p in (8, 16, 32):
            mask = (val_df["material_id"].to_numpy() == mid) & (val_df["num_plies"].to_numpy() == n_p)
            if np.any(mask):
                sub_layups = np.array([bench_layups[k] for k in np.where(mask)[0]], dtype=np.float64)
                solve_clt_batch(sub_layups, mat, bench_loads[mask])
    clt_batch_ms = (time.perf_counter() - t0) * 1000.0

    # 3. PyTorch MLP batched inference (1,000 evaluations) on CPU & current device
    model_cpu = model.to("cpu")
    model_cpu.eval()
    bench_x_scaled = feature_scaler.transform(val_df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)).astype(np.float32)
    bench_tensor_cpu = torch.from_numpy(bench_x_scaled)

    # Warmup
    with torch.no_grad():
        _ = model_cpu(bench_tensor_cpu[:32])

    mlp_cpu_runs: list[float] = []
    for _ in range(10):
        t0 = time.perf_counter()
        with torch.no_grad():
            pred_scaled = model_cpu(bench_tensor_cpu).numpy()
            _ = _model_space_to_targets(pred_scaled, target_scaler)
        mlp_cpu_runs.append((time.perf_counter() - t0) * 1000.0)
    mlp_cpu_ms = float(np.median(mlp_cpu_runs))

    speedup_vs_seq = clt_seq_ms / max(mlp_cpu_ms, 1e-6)
    speedup_vs_batch = clt_batch_ms / max(mlp_cpu_ms, 1e-6)

    metrics: dict[str, Any] = {
        "dataset": {
            "total_samples": int(len(df)),
            "train_samples": int(len(train_idx)),
            "val_samples": int(len(val_idx)),
            "materials": ["T300/5208 Carbon/Epoxy", "E-Glass/Epoxy"],
            "ply_counts": [8, 16, 32],
        },
        "training": {
            "device": str(device),
            "epochs": epochs,
            "batch_size": batch_size,
            "train_time_seconds": round(train_seconds, 2),
            "parameter_count": int(sum(p.numel() for p in model.parameters())),
        },
        "validation_metrics": {
            "overall_r2": round(overall_r2, 5),
            "failure_load_capacity_r2": round(cap_r2, 5),
            "failure_load_capacity_mae_n_per_m": round(cap_mae, 2),
            "failure_load_capacity_mae_kn_per_m": round(cap_mae / 1000.0, 3),
            "max_tsai_wu_r2": round(tw_r2, 5),
            "max_tsai_wu_mae": round(tw_mae, 5),
        },
        "inference_benchmark_per_1000": {
            "exact_clt_sequential_ms": round(clt_seq_ms, 3),
            "exact_clt_vectorized_ms": round(clt_batch_ms, 3),
            "pytorch_mlp_cpu_ms": round(mlp_cpu_ms, 3),
            "speedup_vs_exact_clt_sequential": round(speedup_vs_seq, 2),
            "speedup_vs_exact_clt_vectorized": round(speedup_vs_batch, 2),
        },
    }

    with metrics_path.open("w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    return metrics


if __name__ == "__main__":
    results = train_and_evaluate()
    print(json.dumps(results, indent=2))
