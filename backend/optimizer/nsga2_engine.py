"""NSGA-II multi-objective composite laminate optimizer with Smart Routing.

Simultaneously minimizes normalized laminate weight and maximizes failure load capacity
subject to Tsai-Wu failure index < 1.0 and manufacturability constraints (Symmetric,
Balanced, Max Contiguous Plies).

Smart Routing:
- Standard preset material (T300/5208 or E-Glass/Epoxy) AND zero bending moments
  (Mx == My == Mxy == 0) -> PyTorch MLP Surrogate (`mlp_surrogate.pt`) for evaluation.
- Custom material OR non-zero bending moments -> vectorized NumPy CLT solver
  (`solver_mode: "exact_clt_custom"`).
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable, Sequence

import joblib
import numpy as np
import torch

from backend.ml.features import FEATURE_COLUMNS, build_feature_batch
from backend.ml.train_surrogate import CompositeSurrogateMLP, _model_space_to_targets
from backend.physics.clt_solver import (
    REFERENCE_AREAL_DENSITY_KG_M2,
    CLTResult,
    LayupValidationResult,
    solve_clt,
    solve_clt_batch,
    validate_layup,
)
from backend.physics.materials import E_GLASS_EPOXY, T300_5208, CompositeMaterial, get_material

ALLOWED_ANGLES_DEG = (0.0, 45.0, -45.0, 90.0)
MODELS_DIR = Path(__file__).resolve().parents[1] / "models"


class SurrogatePredictor:
    """Cached PyTorch MLP surrogate predictor for fast population fitness evaluation."""

    def __init__(self, models_dir: Path = MODELS_DIR) -> None:
        model_path = models_dir / "mlp_surrogate.pt"
        scaler_path = models_dir / "scaler.pkl"
        if not model_path.exists() or not scaler_path.exists():
            raise FileNotFoundError(
                f"Surrogate artifacts not found in {models_dir}. Run backend.ml.train_surrogate first."
            )

        ckpt = torch.load(model_path, map_location="cpu", weights_only=True)
        bundle = joblib.load(scaler_path)
        self.feature_scaler = bundle["feature_scaler"]
        self.target_scaler = bundle["target_scaler"]

        self.model = CompositeSurrogateMLP(
            input_dim=ckpt["input_dim"],
            hidden_dim=ckpt["hidden_dim"],
            num_blocks=ckpt["num_blocks"],
            dropout=ckpt["dropout"],
            feat_mean=self.feature_scaler.mean_,
            feat_scale=self.feature_scaler.scale_,
        )
        self.model.load_state_dict(ckpt["model_state_dict"])
        self.model.eval()

    def predict_batch(
        self,
        layups_deg: Sequence[Sequence[float]],
        N_vec: np.ndarray,
        material_id: int,
    ) -> tuple[np.ndarray, np.ndarray]:
        """Return (failure_load_capacity, max_tsai_wu) arrays of shape (B,)."""
        batch_size = len(layups_deg)
        N_batch = np.broadcast_to(N_vec[None, :], (batch_size, 3))
        mat_ids = np.full(batch_size, material_id, dtype=np.int64)
        X = build_feature_batch(layups_deg, N_batch, mat_ids)
        X_scaled = self.feature_scaler.transform(X).astype(np.float32)

        with torch.no_grad():
            pred_scaled = self.model(torch.from_numpy(X_scaled)).numpy()

        pred_phys = _model_space_to_targets(pred_scaled, self.target_scaler)
        cap = pred_phys[:, 0]
        max_tw = pred_phys[:, 1]
        return cap, max_tw


@lru_cache(maxsize=1)
def get_surrogate_predictor() -> SurrogatePredictor:
    """Return a cached SurrogatePredictor singleton."""
    return SurrogatePredictor()


@dataclass
class OptimizationConfig:
    """Configuration for an NSGA-II composite laminate inverse design run."""

    material: CompositeMaterial = T300_5208
    is_custom_material: bool = False
    ply_counts: tuple[int, ...] = (8, 16, 32)
    N: tuple[float, float, float] = (200_000.0, 0.0, 0.0)
    M: tuple[float, float, float] = (0.0, 0.0, 0.0)
    enforce_symmetric: bool = True
    enforce_balanced: bool = True
    enforce_max_contiguous: bool = True
    max_contiguous: int = 4
    max_tsai_wu: float = 1.0
    generations: int = 40
    pop_size: int = 60
    seed: int = 42


@dataclass
class CandidateDesign:
    """Internal evaluated individual during NSGA-II evolution."""

    layup: tuple[int, ...]
    num_plies: int
    norm_weight: float
    failure_load_capacity: float
    max_tsai_wu: float
    constraint_violation: float
    rank: int = 0
    crowding_distance: float = 0.0


@dataclass
class OptimizationResult:
    """Complete verified NSGA-II result ready for API/WebSocket/PDF serialization."""

    solver_mode: str
    routing_reason: str
    elapsed_ms: float
    generations_run: int
    pop_size: int
    pareto_front: list[dict[str, Any]]
    knee_point: dict[str, Any]
    abd_matrices: dict[str, list[list[float]]]
    ply_table: list[dict[str, Any]]
    baseline_comparison: dict[str, Any]
    validation: dict[str, Any]
    loads: dict[str, float]
    material: dict[str, Any]
    dominated_points: list[dict[str, Any]] = field(default_factory=list)


def _format_layup_notation(layup: Sequence[int | float]) -> str:
    """Format ply sequence into compact standard composite stacking notation."""
    ints = [int(round(a)) for a in layup]
    n = len(ints)
    is_sym = n % 2 == 0 and all(ints[i] == ints[n - 1 - i] for i in range(n // 2))
    if is_sym:
        half = "/".join(str(a) for a in ints[: n // 2])
        return f"[{half}]s"
    full = "/".join(str(a) for a in ints)
    return f"[{full}]"


def _max_contiguous_run(layup: Sequence[int]) -> int:
    if not layup:
        return 0
    max_run = 1
    run = 1
    for i in range(1, len(layup)):
        a = 90 if layup[i] == -90 else layup[i]
        b = 90 if layup[i - 1] == -90 else layup[i - 1]
        if a == b:
            run += 1
            if run > max_run:
                max_run = run
        else:
            run = 1
    return max_run


def _repair_layup(
    layup: list[int],
    rng: np.random.Generator,
    enforce_symmetric: bool,
    enforce_balanced: bool,
) -> tuple[int, ...]:
    """Repair a layup to satisfy symmetry and/or +45/-45 balance constraints."""
    n = len(layup)
    arr = list(layup)

    if enforce_symmetric:
        half_n = n // 2
        half = arr[:half_n]
        if enforce_balanced:
            half = _balance_segment(half, rng)
        return tuple(half + half[::-1])

    if enforce_balanced:
        arr = _balance_segment(arr, rng)
    return tuple(arr)


def _balance_segment(segment: list[int], rng: np.random.Generator) -> list[int]:
    """Ensure +45 and -45 counts match inside a ply segment."""
    seg = list(segment)
    pos_idx = [i for i, a in enumerate(seg) if a == 45]
    neg_idx = [i for i, a in enumerate(seg) if a == -45]

    while len(pos_idx) > len(neg_idx) + 1:
        pick = pos_idx.pop(int(rng.integers(0, len(pos_idx))))
        seg[pick] = -45
        neg_idx.append(pick)
    while len(neg_idx) > len(pos_idx) + 1:
        pick = neg_idx.pop(int(rng.integers(0, len(neg_idx))))
        seg[pick] = 45
        pos_idx.append(pick)

    if len(pos_idx) > len(neg_idx):
        pick = pos_idx[int(rng.integers(0, len(pos_idx)))]
        seg[pick] = int(rng.choice([0, 90]))
    elif len(neg_idx) > len(pos_idx):
        pick = neg_idx[int(rng.integers(0, len(neg_idx)))]
        seg[pick] = int(rng.choice([0, 90]))
    return seg


def _sample_random_layup(
    num_plies: int,
    rng: np.random.Generator,
    enforce_symmetric: bool,
    enforce_balanced: bool,
    enforce_max_contiguous: bool,
    max_contiguous: int,
) -> tuple[int, ...]:
    """Sample a random layup respecting structural rules where feasible."""
    for _ in range(12):
        if enforce_symmetric:
            half_n = num_plies // 2
            if enforce_balanced:
                max_pairs = half_n // 2
                n_pairs = int(rng.integers(0, max_pairs + 1))
                n_axis = half_n - 2 * n_pairs
                half = np.concatenate(
                    [rng.choice([0, 90], size=n_axis), np.tile([45, -45], n_pairs)]
                )
                rng.shuffle(half)
                candidate = tuple(int(x) for x in half) + tuple(int(x) for x in half[::-1])
            else:
                half = [int(x) for x in rng.choice([0, 45, -45, 90], size=half_n)]
                candidate = tuple(half + half[::-1])
        else:
            raw = [int(x) for x in rng.choice([0, 45, -45, 90], size=num_plies)]
            candidate = _repair_layup(raw, rng, False, enforce_balanced)

        if not enforce_max_contiguous or _max_contiguous_run(candidate) <= max_contiguous:
            return candidate
    return candidate


def _crossover_and_mutate(
    p1: CandidateDesign,
    p2: CandidateDesign,
    ply_counts: tuple[int, ...],
    rng: np.random.Generator,
    config: OptimizationConfig,
) -> tuple[int, ...]:
    """Generate one offspring layup via crossover and composite-aware mutation."""
    if p1.num_plies == p2.num_plies:
        n = p1.num_plies
        if config.enforce_symmetric:
            half_n = n // 2
            cut = int(rng.integers(1, max(2, half_n)))
            child_seg = list(p1.layup[:cut] + p2.layup[cut:half_n])
            child_raw = child_seg + child_seg[::-1]
        else:
            cut = int(rng.integers(1, n))
            child_raw = list(p1.layup[:cut] + p2.layup[cut:])
    else:
        donor = p1 if rng.random() < 0.5 else p2
        child_raw = list(donor.layup)

    # Ply-count mutation across allowed ply counts
    if len(ply_counts) > 1 and rng.random() < 0.25:
        target_n = int(rng.choice(ply_counts))
        if target_n != len(child_raw):
            if target_n < len(child_raw):
                if config.enforce_symmetric:
                    child_seg = child_raw[: target_n // 2]
                    child_raw = child_seg + child_seg[::-1]
                else:
                    child_raw = child_raw[:target_n]
            else:
                extra = _sample_random_layup(
                    target_n,
                    rng,
                    config.enforce_symmetric,
                    config.enforce_balanced,
                    config.enforce_max_contiguous,
                    config.max_contiguous,
                )
                return extra

    # Angle mutation
    n = len(child_raw)
    seg_len = n // 2 if config.enforce_symmetric else n
    seg = list(child_raw[:seg_len])
    if rng.random() < 0.70 and seg_len >= 2:
        n_mut = 1 if seg_len <= 4 else 2
        for _ in range(n_mut):
            idx = int(rng.integers(0, seg_len))
            seg[idx] = int(rng.choice([0, 45, -45, 90]))
    if rng.random() < 0.45 and seg_len >= 2:
        i, j = rng.choice(seg_len, size=2, replace=False)
        seg[i], seg[j] = seg[j], seg[i]

    full = seg + seg[::-1] if config.enforce_symmetric else seg
    return _repair_layup(full, rng, config.enforce_symmetric, config.enforce_balanced)


def _compute_constraint_violation(
    layup: tuple[int, ...],
    max_tsai_wu: float,
    config: OptimizationConfig,
) -> float:
    """Compute scalar constraint violation CV >= 0 (0.0 means fully feasible)."""
    cv = max(0.0, float(max_tsai_wu) - config.max_tsai_wu)

    n = len(layup)
    if config.enforce_symmetric:
        if n % 2 != 0 or any(layup[i] != layup[n - 1 - i] for i in range(n // 2)):
            cv += 1.0

    if config.enforce_balanced:
        pos = sum(1 for a in layup if a == 45)
        neg = sum(1 for a in layup if a == -45)
        cv += float(abs(pos - neg))

    if config.enforce_max_contiguous:
        run = _max_contiguous_run(layup)
        if run > config.max_contiguous:
            cv += float(run - config.max_contiguous) * 0.5

    return cv


def _dominates(a: CandidateDesign, b: CandidateDesign) -> bool:
    """Deb's constrained Pareto dominance (min weight, max failure_load_capacity)."""
    if a.constraint_violation == 0.0 and b.constraint_violation > 0.0:
        return True
    if a.constraint_violation > 0.0 and b.constraint_violation == 0.0:
        return False
    if a.constraint_violation > 0.0 and b.constraint_violation > 0.0:
        return a.constraint_violation < b.constraint_violation

    better_or_eq = (
        a.norm_weight <= b.norm_weight
        and a.failure_load_capacity >= b.failure_load_capacity
    )
    strictly_better = (
        a.norm_weight < b.norm_weight
        or a.failure_load_capacity > b.failure_load_capacity
    )
    return better_or_eq and strictly_better


def _fast_non_dominated_sort(population: list[CandidateDesign]) -> list[list[int]]:
    """Standard NSGA-II O(MN^2) non-dominated sorting returning index fronts."""
    n = len(population)
    domination_counts = [0] * n
    dominated_sets: list[list[int]] = [[] for _ in range(n)]
    fronts: list[list[int]] = [[]]

    for p in range(n):
        for q in range(p + 1, n):
            if _dominates(population[p], population[q]):
                dominated_sets[p].append(q)
                domination_counts[q] += 1
            elif _dominates(population[q], population[p]):
                dominated_sets[q].append(p)
                domination_counts[p] += 1

    for p in range(n):
        if domination_counts[p] == 0:
            population[p].rank = 0
            fronts[0].append(p)

    i = 0
    while fronts[i]:
        next_front: list[int] = []
        for p in fronts[i]:
            for q in dominated_sets[p]:
                domination_counts[q] -= 1
                if domination_counts[q] == 0:
                    population[q].rank = i + 1
                    next_front.append(q)
        i += 1
        fronts.append(next_front)

    fronts.pop()
    return fronts


def _assign_crowding_distance(population: list[CandidateDesign], front: list[int]) -> None:
    """Assign NSGA-II crowding distances on a single non-dominated front."""
    if not front:
        return
    if len(front) <= 2:
        for idx in front:
            population[idx].crowding_distance = float("inf")
        return

    for idx in front:
        population[idx].crowding_distance = 0.0

    for attr in ("norm_weight", "failure_load_capacity"):
        sorted_front = sorted(front, key=lambda idx: getattr(population[idx], attr))
        population[sorted_front[0]].crowding_distance = float("inf")
        population[sorted_front[-1]].crowding_distance = float("inf")
        lo = getattr(population[sorted_front[0]], attr)
        hi = getattr(population[sorted_front[-1]], attr)
        span = max(hi - lo, 1e-12)
        for k in range(1, len(sorted_front) - 1):
            prev_v = getattr(population[sorted_front[k - 1]], attr)
            next_v = getattr(population[sorted_front[k + 1]], attr)
            population[sorted_front[k]].crowding_distance += (next_v - prev_v) / span


def _evaluate_layups(
    layups: list[tuple[int, ...]],
    config: OptimizationConfig,
    use_surrogate: bool,
) -> list[CandidateDesign]:
    """Evaluate a list of layups via Smart Routing (PyTorch surrogate or exact CLT)."""
    if not layups:
        return []

    N_arr = np.asarray(config.N, dtype=np.float64)
    M_arr = np.asarray(config.M, dtype=np.float64)
    mat = config.material

    if use_surrogate:
        predictor = get_surrogate_predictor()
        caps, tws = predictor.predict_batch(layups, N_arr, mat.material_id)
    else:
        caps = np.empty(len(layups), dtype=np.float64)
        tws = np.empty(len(layups), dtype=np.float64)
        by_len: dict[int, list[int]] = {}
        for idx, lyp in enumerate(layups):
            by_len.setdefault(len(lyp), []).append(idx)
        for n_plies, idxs in by_len.items():
            sub_layups = np.array([layups[i] for i in idxs], dtype=np.float64)
            N_batch = np.broadcast_to(N_arr[None, :], (len(idxs), 3))
            M_batch = np.broadcast_to(M_arr[None, :], (len(idxs), 3))
            sub_tw, _, sub_cap = solve_clt_batch(sub_layups, mat, N_batch, M_batch)
            for pos, orig_idx in enumerate(idxs):
                tws[orig_idx] = sub_tw[pos]
                caps[orig_idx] = sub_cap[pos]

    designs: list[CandidateDesign] = []
    for idx, layup in enumerate(layups):
        n_plies = len(layup)
        norm_w = float((mat.density * n_plies * mat.ply_thickness) / REFERENCE_AREAL_DENSITY_KG_M2)
        cap = float(caps[idx])
        tw = float(tws[idx])
        cv = _compute_constraint_violation(layup, tw, config)
        designs.append(
            CandidateDesign(
                layup=layup,
                num_plies=n_plies,
                norm_weight=norm_w,
                failure_load_capacity=cap,
                max_tsai_wu=tw,
                constraint_violation=cv,
            )
        )
    return designs


def _quasi_isotropic_layup(num_plies: int) -> tuple[int, ...]:
    """Build a symmetric balanced quasi-isotropic [0, 45, -45, 90] layup."""
    if num_plies % 8 == 0:
        repeats = num_plies // 8
        half = [0, 45, -45, 90] * repeats
        return tuple(half + half[::-1])
    half_n = num_plies // 2
    base = [0, 45, -45, 90]
    half = [base[i % 4] for i in range(half_n)]
    return tuple(half + half[::-1])


def _serialize_verified_point(
    clt_res: CLTResult,
    val_res: LayupValidationResult,
    config: OptimizationConfig,
) -> dict[str, Any]:
    """Convert exact CLTResult + LayupValidationResult into JSON-friendly dictionary."""
    feasible = (
        clt_res.max_tsai_wu < config.max_tsai_wu
        and (not config.enforce_symmetric or val_res.is_symmetric)
        and (not config.enforce_balanced or val_res.is_balanced)
        and (not config.enforce_max_contiguous or val_res.respects_max_contiguous)
    )
    return {
        "layup": [int(round(a)) for a in clt_res.layup_deg],
        "layup_notation": _format_layup_notation(clt_res.layup_deg),
        "num_plies": clt_res.num_plies,
        "total_thickness_mm": round(clt_res.total_thickness * 1000.0, 4),
        "areal_density_kg_m2": round(clt_res.areal_density, 4),
        "normalized_weight": round(clt_res.normalized_weight, 5),
        "failure_load_capacity": round(clt_res.failure_load_capacity, 2),
        "failure_load_capacity_kn_m": round(clt_res.failure_load_capacity / 1000.0, 3),
        "max_tsai_wu": round(clt_res.max_tsai_wu, 5),
        "reserve_factor": round(clt_res.reserve_factor, 4),
        "critical_ply_index": clt_res.critical_ply_index,
        "effective_Ex_gpa": round(clt_res.effective_Ex / 1.0e9, 3),
        "effective_Ey_gpa": round(clt_res.effective_Ey / 1.0e9, 3),
        "effective_Gxy_gpa": round(clt_res.effective_Gxy / 1.0e9, 3),
        "effective_nuxy": round(clt_res.effective_nuxy, 4),
        "load_to_weight_ratio_kn_m_per_kg": round(
            (clt_res.failure_load_capacity / 1000.0) / max(clt_res.areal_density, 1e-9), 3
        ),
        "feasible": feasible,
        "validation": {
            "is_valid": val_res.is_valid,
            "is_symmetric": val_res.is_symmetric,
            "is_balanced": val_res.is_balanced,
            "respects_max_contiguous": val_res.respects_max_contiguous,
            "max_contiguous_found": val_res.max_contiguous_found,
            "max_B_norm": val_res.max_B_norm,
            "violations": list(val_res.violations),
        },
    }


def _select_knee_index(points: list[dict[str, Any]]) -> int:
    """Select the Utopia-distance knee point among verified Pareto-optimal candidates."""
    feasible_indices = [i for i, p in enumerate(points) if p["feasible"]]
    pool = feasible_indices if feasible_indices else list(range(len(points)))
    if len(pool) == 1:
        return pool[0]

    weights = np.array([points[i]["normalized_weight"] for i in pool], dtype=np.float64)
    caps = np.array([points[i]["failure_load_capacity"] for i in pool], dtype=np.float64)

    w_span = max(float(weights.max() - weights.min()), 1e-12)
    c_span = max(float(caps.max() - caps.min()), 1e-12)

    w_norm = (weights - weights.min()) / w_span
    c_norm = (caps.max() - caps) / c_span  # 0 at max capacity, 1 at min capacity
    dists = np.sqrt(w_norm**2 + c_norm**2)
    return pool[int(np.argmin(dists))]


def _build_ply_table(clt_res: CLTResult, material: CompositeMaterial) -> list[dict[str, Any]]:
    """Build detailed ply-by-ply stress & Tsai-Wu summary table for a laminate."""
    n = clt_res.num_plies
    t_mm = material.ply_thickness * 1000.0
    total_h_mm = n * t_mm
    rows: list[dict[str, Any]] = []
    for k in range(n):
        z_bot = -0.5 * total_h_mm + k * t_mm
        z_top = z_bot + t_mm
        z_mid = 0.5 * (z_bot + z_top)
        s1, s2, t12 = clt_res.ply_stresses_local[k]
        tw = float(clt_res.ply_tsai_wu[k])
        rf = float(clt_res.ply_reserve_factors[k])
        rows.append(
            {
                "ply_number": k + 1,
                "angle_deg": int(round(clt_res.layup_deg[k])),
                "z_mid_mm": round(z_mid, 4),
                "sigma_1_mpa": round(float(s1) / 1.0e6, 3),
                "sigma_2_mpa": round(float(s2) / 1.0e6, 3),
                "tau_12_mpa": round(float(t12) / 1.0e6, 3),
                "tsai_wu_index": round(tw, 5),
                "reserve_factor": round(rf, 4) if np.isfinite(rf) else None,
                "is_critical": k == clt_res.critical_ply_index,
                "status": "FAIL" if tw >= 1.0 else ("CRITICAL" if k == clt_res.critical_ply_index else "SAFE"),
            }
        )
    return rows


def run_nsga2(
    config: OptimizationConfig,
    progress_callback: Callable[[dict[str, Any]], None] | None = None,
) -> OptimizationResult:
    """Execute multi-objective NSGA-II with Smart Routing and exact final CLT verification."""
    t_start = time.perf_counter()
    rng = np.random.default_rng(config.seed)

    is_standard_preset = (not config.is_custom_material) and (
        config.material.material_id in (T300_5208.material_id, E_GLASS_EPOXY.material_id)
    )
    has_zero_bending = all(abs(m) <= 1e-12 for m in config.M)
    surrogate_ply_ok = all(p in (8, 16, 32) for p in config.ply_counts)
    use_surrogate = is_standard_preset and has_zero_bending and surrogate_ply_ok

    if use_surrogate:
        solver_mode = "pytorch_surrogate"
        routing_reason = (
            f"Standard preset ({config.material.name}) with pure in-plane loads -> "
            "routed to PyTorch MLP surrogate."
        )
    else:
        solver_mode = "exact_clt_custom"
        reasons = []
        if not is_standard_preset:
            reasons.append("custom material")
        if not has_zero_bending:
            reasons.append("non-zero bending moments")
        if not surrogate_ply_ok:
            reasons.append("non-standard ply counts")
        routing_reason = f"Detected {', '.join(reasons)} -> routed to vectorized NumPy CLT solver."

    # Build initial unique population across allowed ply counts
    seen_layups: set[tuple[int, ...]] = set()
    init_layups: list[tuple[int, ...]] = []

    # Seed with Quasi-Isotropic and balanced 0/90/+-45 anchors for each ply count
    for n_p in config.ply_counts:
        for seed_lyp in (
            _quasi_isotropic_layup(n_p),
            tuple(([0, 0, 45, -45] * max(1, n_p // 8))[: n_p // 2] + (([0, 0, 45, -45] * max(1, n_p // 8))[: n_p // 2])[::-1])
            if config.enforce_symmetric
            else _quasi_isotropic_layup(n_p),
        ):
            if len(seed_lyp) == n_p and seed_lyp not in seen_layups:
                seen_layups.add(seed_lyp)
                init_layups.append(seed_lyp)

    attempts = 0
    while len(init_layups) < config.pop_size and attempts < config.pop_size * 10:
        n_p = int(rng.choice(config.ply_counts))
        lyp = _sample_random_layup(
            n_p,
            rng,
            config.enforce_symmetric,
            config.enforce_balanced,
            config.enforce_max_contiguous,
            config.max_contiguous,
        )
        if lyp not in seen_layups:
            seen_layups.add(lyp)
            init_layups.append(lyp)
        attempts += 1

    while len(init_layups) < config.pop_size:
        n_p = int(rng.choice(config.ply_counts))
        init_layups.append(
            _sample_random_layup(
                n_p,
                rng,
                config.enforce_symmetric,
                config.enforce_balanced,
                config.enforce_max_contiguous,
                config.max_contiguous,
            )
        )

    population = _evaluate_layups(init_layups, config, use_surrogate)
    fronts = _fast_non_dominated_sort(population)
    for front in fronts:
        _assign_crowding_distance(population, front)

    def _emit_progress(gen: int) -> None:
        if progress_callback is None:
            return
        preview = [
            {
                "layup": list(population[idx].layup),
                "layup_notation": _format_layup_notation(population[idx].layup),
                "num_plies": population[idx].num_plies,
                "normalized_weight": round(population[idx].norm_weight, 5),
                "failure_load_capacity": round(population[idx].failure_load_capacity, 2),
                "failure_load_capacity_kn_m": round(population[idx].failure_load_capacity / 1000.0, 3),
                "max_tsai_wu": round(population[idx].max_tsai_wu, 4),
                "feasible": population[idx].constraint_violation == 0.0,
            }
            for idx in fronts[0][:15]
        ]
        progress_callback(
            {
                "type": "progress",
                "generation": gen,
                "total_generations": config.generations,
                "elapsed_ms": round((time.perf_counter() - t_start) * 1000.0, 2),
                "solver_mode": solver_mode,
                "pareto_preview": preview,
            }
        )

    _emit_progress(0)

    for gen in range(1, config.generations + 1):
        offspring_layups: list[tuple[int, ...]] = []
        pop_len = len(population)
        for _ in range(config.pop_size):
            i1, i2 = rng.integers(0, pop_len, size=2)
            p1 = population[i1] if (population[i1].rank, -population[i1].crowding_distance) <= (population[i2].rank, -population[i2].crowding_distance) else population[i2]
            i3, i4 = rng.integers(0, pop_len, size=2)
            p2 = population[i3] if (population[i3].rank, -population[i3].crowding_distance) <= (population[i4].rank, -population[i4].crowding_distance) else population[i4]
            offspring_layups.append(_crossover_and_mutate(p1, p2, config.ply_counts, rng, config))

        offspring = _evaluate_layups(offspring_layups, config, use_surrogate)
        combined = population + offspring

        # Deduplicate genotype pool so Pareto front stays diverse across ply counts/angles
        unique_map: dict[tuple[int, ...], CandidateDesign] = {}
        for ind in combined:
            if ind.layup not in unique_map:
                unique_map[ind.layup] = ind
        pool = list(unique_map.values())

        pool_fronts = _fast_non_dominated_sort(pool)
        next_pop: list[CandidateDesign] = []
        for front in pool_fronts:
            _assign_crowding_distance(pool, front)
            if len(next_pop) + len(front) <= config.pop_size:
                next_pop.extend(pool[idx] for idx in front)
            else:
                remaining = config.pop_size - len(next_pop)
                sorted_front = sorted(front, key=lambda idx: pool[idx].crowding_distance, reverse=True)
                next_pop.extend(pool[idx] for idx in sorted_front[:remaining])
                break

        # Pad if unique pool was smaller than pop_size
        if len(next_pop) < config.pop_size:
            extras = [ind for ind in combined if len(next_pop) < config.pop_size]
            next_pop.extend(extras[: config.pop_size - len(next_pop)])

        population = next_pop
        fronts = _fast_non_dominated_sort(population)
        for front in fronts:
            _assign_crowding_distance(population, front)

        if gen % 5 == 0 or gen == config.generations:
            _emit_progress(gen)

    # Exact CLT verification on all frontier points + best feasible representative per ply count
    candidate_indices: list[int] = list(fronts[0])
    for n_p in config.ply_counts:
        same_p = [i for i, ind in enumerate(population) if ind.num_plies == n_p]
        if same_p:
            best_p = min(
                same_p,
                key=lambda i: (population[i].constraint_violation > 0.0, population[i].constraint_violation, -population[i].failure_load_capacity),
            )
            if best_p not in candidate_indices:
                candidate_indices.append(best_p)

    N_arr = np.asarray(config.N, dtype=np.float64)
    M_arr = np.asarray(config.M, dtype=np.float64)

    verified_clt: list[tuple[CLTResult, LayupValidationResult, dict[str, Any]]] = []
    seen_verified: set[tuple[int, ...]] = set()
    for idx in candidate_indices:
        lyp = population[idx].layup
        if lyp in seen_verified:
            continue
        seen_verified.add(lyp)
        clt_res = solve_clt(lyp, config.material, N=N_arr, M=M_arr)
        val_res = validate_layup(lyp, config.material, max_contiguous=config.max_contiguous)
        verified_clt.append((clt_res, val_res, _serialize_verified_point(clt_res, val_res, config)))

    # Re-filter exact non-dominated frontier using verified exact CLT values
    verified_objs: list[CandidateDesign] = []
    for clt_res, val_res, pt in verified_clt:
        cv = 0.0 if pt["feasible"] else max(0.0, clt_res.max_tsai_wu - config.max_tsai_wu) + (0.0 if val_res.is_valid else 1.0)
        verified_objs.append(
            CandidateDesign(
                layup=tuple(pt["layup"]),
                num_plies=clt_res.num_plies,
                norm_weight=clt_res.normalized_weight,
                failure_load_capacity=clt_res.failure_load_capacity,
                max_tsai_wu=clt_res.max_tsai_wu,
                constraint_violation=cv,
            )
        )
    exact_fronts = _fast_non_dominated_sort(verified_objs)
    frontier_indices = sorted(exact_fronts[0], key=lambda i: verified_clt[i][2]["normalized_weight"])

    pareto_front = [verified_clt[i][2] for i in frontier_indices]
    knee_local_idx = _select_knee_index(pareto_front)
    knee_orig_idx = frontier_indices[knee_local_idx]
    knee_clt, knee_val, knee_point = verified_clt[knee_orig_idx]

    # Quasi-Isotropic baseline: lightest feasible QI across allowed ply counts (or matching largest if infeasible)
    qi_results: list[tuple[CLTResult, LayupValidationResult, dict[str, Any]]] = []
    for n_p in sorted(config.ply_counts):
        qi_lyp = _quasi_isotropic_layup(n_p)
        qi_clt = solve_clt(qi_lyp, config.material, N=N_arr, M=M_arr)
        qi_val = validate_layup(qi_lyp, config.material, max_contiguous=config.max_contiguous)
        qi_results.append((qi_clt, qi_val, _serialize_verified_point(qi_clt, qi_val, config)))

    feasible_qi = [item for item in qi_results if item[2]["feasible"]]
    lightest_qi_clt, _, lightest_qi_pt = feasible_qi[0] if feasible_qi else qi_results[-1]

    qi_by_plies: dict[int, tuple[CLTResult, dict[str, Any]]] = {
        clt_r.num_plies: (clt_r, pt_r) for clt_r, _, pt_r in qi_results
    }

    feasible_ai_pts = [pt for pt in pareto_front if pt["feasible"]]
    min_feasible_ai_weight = (
        min(pt["normalized_weight"] for pt in feasible_ai_pts)
        if feasible_ai_pts
        else knee_clt.normalized_weight
    )
    min_weight_savings_pct = (
        (lightest_qi_clt.normalized_weight - min_feasible_ai_weight)
        / max(lightest_qi_clt.normalized_weight, 1e-12)
    ) * 100.0

    def _build_baseline_comparison(pt_clt: CLTResult) -> dict[str, Any]:
        if pt_clt.num_plies in qi_by_plies:
            same_qi_clt, same_qi_pt = qi_by_plies[pt_clt.num_plies]
        else:
            same_lyp = _quasi_isotropic_layup(pt_clt.num_plies)
            same_qi_clt = solve_clt(same_lyp, config.material, N=N_arr, M=M_arr)
            same_qi_val = validate_layup(same_lyp, config.material, max_contiguous=config.max_contiguous)
            same_qi_pt = _serialize_verified_point(same_qi_clt, same_qi_val, config)

        if pt_clt.num_plies <= lightest_qi_clt.num_plies:
            base_clt, base_pt = lightest_qi_clt, lightest_qi_pt
        else:
            base_clt, base_pt = same_qi_clt, same_qi_pt

        w_sav = ((base_clt.normalized_weight - pt_clt.normalized_weight) / max(base_clt.normalized_weight, 1e-12)) * 100.0
        f_gain = ((pt_clt.failure_load_capacity - base_clt.failure_load_capacity) / max(base_clt.failure_load_capacity, 1e-12)) * 100.0
        pt_ltw = (pt_clt.failure_load_capacity / 1000.0) / max(pt_clt.areal_density, 1e-9)
        base_ltw_val = (base_clt.failure_load_capacity / 1000.0) / max(base_clt.areal_density, 1e-9)
        ltw_g = ((pt_ltw - base_ltw_val) / max(base_ltw_val, 1e-12)) * 100.0
        same_gain = ((pt_clt.failure_load_capacity - same_qi_clt.failure_load_capacity) / max(same_qi_clt.failure_load_capacity, 1e-12)) * 100.0

        return {
            "baseline_layup": base_pt["layup"],
            "baseline_layup_notation": base_pt["layup_notation"],
            "baseline_num_plies": base_pt["num_plies"],
            "baseline_normalized_weight": base_pt["normalized_weight"],
            "baseline_areal_density_kg_m2": base_pt["areal_density_kg_m2"],
            "baseline_failure_load_capacity": base_pt["failure_load_capacity"],
            "baseline_failure_load_capacity_kn_m": base_pt["failure_load_capacity_kn_m"],
            "baseline_max_tsai_wu": base_pt["max_tsai_wu"],
            "baseline_feasible": base_pt["feasible"],
            "lightest_feasible_qi_num_plies": lightest_qi_pt["num_plies"],
            "min_weight_savings_pct": round(min_weight_savings_pct, 2),
            "weight_savings_pct": round(w_sav, 2),
            "failure_load_gain_pct": round(f_gain, 2),
            "same_ply_qi_failure_load_gain_pct": round(same_gain, 2),
            "knee_load_to_weight_ratio_kn_m_per_kg": round(pt_ltw, 3),
            "baseline_load_to_weight_ratio_kn_m_per_kg": round(base_ltw_val, 3),
            "load_to_weight_gain_pct": round(ltw_g, 2),
        }

    # Attach exact [A][B][D], ply table, baseline comparison, and knee flag to every Pareto point
    for local_i, orig_i in enumerate(frontier_indices):
        pt_clt, _, pt_dict = verified_clt[orig_i]
        pt_dict["is_knee"] = local_i == knee_local_idx
        pt_dict["abd_matrices"] = {
            "A": np.round(pt_clt.A, 4).tolist(),
            "B": np.round(pt_clt.B, 6).tolist(),
            "D": np.round(pt_clt.D, 6).tolist(),
        }
        pt_dict["ply_table"] = _build_ply_table(pt_clt, config.material)
        pt_dict["baseline_comparison"] = _build_baseline_comparison(pt_clt)

    baseline_comparison = knee_point["baseline_comparison"]
    abd_matrices = knee_point["abd_matrices"]
    ply_table = knee_point["ply_table"]

    # Collect up to 40 dominated population points for Pareto chart context
    frontier_layups = {tuple(pt["layup"]) for pt in pareto_front}
    dominated_points: list[dict[str, Any]] = []
    seen_dom: set[tuple[int, ...]] = set()
    for ind in population:
        if ind.layup in frontier_layups or ind.layup in seen_dom:
            continue
        seen_dom.add(ind.layup)
        dominated_points.append(
            {
                "layup_notation": _format_layup_notation(ind.layup),
                "num_plies": ind.num_plies,
                "normalized_weight": round(ind.norm_weight, 5),
                "failure_load_capacity": round(ind.failure_load_capacity, 2),
                "failure_load_capacity_kn_m": round(ind.failure_load_capacity / 1000.0, 3),
                "max_tsai_wu": round(ind.max_tsai_wu, 4),
                "feasible": ind.constraint_violation == 0.0,
            }
        )
        if len(dominated_points) >= 40:
            break

    elapsed_ms = round((time.perf_counter() - t_start) * 1000.0, 2)

    return OptimizationResult(
        solver_mode=solver_mode,
        routing_reason=routing_reason,
        elapsed_ms=elapsed_ms,
        generations_run=config.generations,
        pop_size=config.pop_size,
        pareto_front=pareto_front,
        knee_point=knee_point,
        abd_matrices=abd_matrices,
        ply_table=ply_table,
        baseline_comparison=baseline_comparison,
        validation=knee_point["validation"],
        loads={
            "Nx": float(config.N[0]),
            "Ny": float(config.N[1]),
            "Nxy": float(config.N[2]),
            "Mx": float(config.M[0]),
            "My": float(config.M[1]),
            "Mxy": float(config.M[2]),
        },
        material={
            "name": config.material.name,
            "material_id": config.material.material_id,
            "E1_gpa": round(config.material.E1 / 1.0e9, 3),
            "E2_gpa": round(config.material.E2 / 1.0e9, 3),
            "G12_gpa": round(config.material.G12 / 1.0e9, 3),
            "nu12": config.material.nu12,
            "ply_thickness_mm": round(config.material.ply_thickness * 1000.0, 4),
            "density_kg_m3": config.material.density,
        },
        dominated_points=dominated_points,
    )


def parse_optimization_request(payload: dict[str, Any]) -> OptimizationConfig:
    """Parse flexible JSON request payloads into a validated OptimizationConfig."""
    mat_key = payload.get("material", "T300/5208")
    custom_mat_data = payload.get("custom_material")

    if custom_mat_data:
        is_custom = True
        material = CompositeMaterial(
            name=str(custom_mat_data.get("name", "Custom Composite")),
            material_id=-1,
            E1=float(custom_mat_data["E1"]) * (1.0e9 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            E2=float(custom_mat_data["E2"]) * (1.0e9 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            G12=float(custom_mat_data["G12"]) * (1.0e9 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            nu12=float(custom_mat_data["nu12"]),
            ply_thickness=float(custom_mat_data["ply_thickness"]) * (1.0e-3 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            density=float(custom_mat_data["density"]),
            Xt=float(custom_mat_data["Xt"]) * (1.0e6 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            Xc=float(custom_mat_data["Xc"]) * (1.0e6 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            Yt=float(custom_mat_data["Yt"]) * (1.0e6 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            Yc=float(custom_mat_data["Yc"]) * (1.0e6 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
            S=float(custom_mat_data["S"]) * (1.0e6 if custom_mat_data.get("units", "SI") == "engineering" else 1.0),
        )
    else:
        is_custom = False
        material = get_material(mat_key)

    plies_raw = payload.get("plies", [8, 16, 32])
    fixed_plies = bool(payload.get("fixed_plies", False))
    if plies_raw is None or plies_raw == "auto":
        ply_counts = (8, 16, 32)
    elif isinstance(plies_raw, (list, tuple)):
        ply_counts = tuple(sorted({int(p) for p in plies_raw}))
    elif isinstance(plies_raw, int):
        if fixed_plies:
            ply_counts = (int(plies_raw),)
        else:
            candidates = tuple(p for p in (8, 16, 32) if p <= int(plies_raw))
            ply_counts = candidates if candidates else (int(plies_raw),)
    else:
        ply_counts = (8, 16, 32)

    loads_raw = payload.get("loads", {})
    if isinstance(loads_raw, (list, tuple)):
        nx = float(loads_raw[0])
        ny = float(loads_raw[1]) if len(loads_raw) > 1 else 0.0
        nxy = float(loads_raw[2]) if len(loads_raw) > 2 else 0.0
        mx = float(loads_raw[3]) if len(loads_raw) > 3 else 0.0
        my = float(loads_raw[4]) if len(loads_raw) > 4 else 0.0
        mxy = float(loads_raw[5]) if len(loads_raw) > 5 else 0.0
    else:
        nx = float(loads_raw.get("Nx", 200_000.0))
        ny = float(loads_raw.get("Ny", 0.0))
        nxy = float(loads_raw.get("Nxy", 0.0))
        mx = float(loads_raw.get("Mx", 0.0))
        my = float(loads_raw.get("My", 0.0))
        mxy = float(loads_raw.get("Mxy", 0.0))

    constraints = payload.get("constraints", {}) or {}
    return OptimizationConfig(
        material=material,
        is_custom_material=is_custom,
        ply_counts=ply_counts,
        N=(nx, ny, nxy),
        M=(mx, my, mxy),
        enforce_symmetric=bool(constraints.get("symmetric", True)),
        enforce_balanced=bool(constraints.get("balanced", True)),
        enforce_max_contiguous=bool(constraints.get("enforce_max_contiguous", True)),
        max_contiguous=int(constraints.get("max_contiguous", 4)),
        max_tsai_wu=float(constraints.get("max_tsai_wu", 1.0)),
        generations=max(5, min(int(payload.get("generations", 40)), 200)),
        pop_size=max(16, min(int(payload.get("pop_size", 60)), 300)),
        seed=int(payload.get("seed", 42)),
    )
