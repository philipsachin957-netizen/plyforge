"""Exact, vectorized NumPy Classical Lamination Theory (CLT) solver and layup validator.

All inputs and outputs use consistent SI base units:
- Moduli / stresses: Pascals (Pa)
- Coordinates / thickness: meters (m)
- In-plane loads (Nx, Ny, Nxy): N/m
- Bending moments (Mx, My, Mxy): N*m/m (= N)
- Angles: degrees (converted internally to radians)
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Sequence

import numpy as np

from backend.physics.materials import CompositeMaterial, T300_5208

# Reference areal density for normalized_weight: 32 plies of 0.125 mm E-Glass/Epoxy (7.2 kg/m^2)
REFERENCE_AREAL_DENSITY_KG_M2 = 7.2


@dataclass(frozen=True)
class CLTResult:
    """Complete output of a Classical Lamination Theory laminate analysis."""

    layup_deg: tuple[float, ...]
    material_name: str
    num_plies: int
    total_thickness: float
    areal_density: float
    normalized_weight: float

    # Stiffness matrices
    Q: np.ndarray  # (3, 3) Pa
    A: np.ndarray  # (3, 3) N/m
    B: np.ndarray  # (3, 3) N
    D: np.ndarray  # (3, 3) N*m
    ABD: np.ndarray  # (6, 6)

    # Kinematics
    midplane_strains: np.ndarray  # (3,) [eps_x0, eps_y0, gamma_xy0]
    curvatures: np.ndarray  # (3,) [kappa_x, kappa_y, kappa_xy] (1/m)

    # Ply-level responses (length = num_plies)
    ply_stresses_local: np.ndarray  # (N, 3) [sigma_1, sigma_2, tau_12] at ply midplane (Pa)
    ply_tsai_wu: np.ndarray  # (N,) worst-case Tsai-Wu index within each ply
    ply_reserve_factors: np.ndarray  # (N,) minimum Reserve Factor within each ply

    # Laminate-level failure & effective stiffness metrics
    max_tsai_wu: float
    critical_ply_index: int
    reserve_factor: float
    failure_load_capacity: float  # N/m (reserve_factor * ||N||)
    effective_Ex: float  # Pa
    effective_Ey: float  # Pa
    effective_Gxy: float  # Pa
    effective_nuxy: float
    max_B_norm: float  # max |B_ij| (N)


@dataclass(frozen=True)
class LayupValidationResult:
    """Validation report for composite laminate manufacturing/design rules."""

    is_valid: bool
    is_symmetric: bool
    is_balanced: bool
    respects_max_contiguous: bool
    max_contiguous_found: int
    max_contiguous_limit: int
    max_B_norm: float
    max_A16_A26_norm: float
    violations: tuple[str, ...] = field(default_factory=tuple)


def _normalize_angle_deg(angle: float) -> float:
    """Normalize a ply angle (degrees) into (-90, 90] since fiber orientation is pi-periodic."""
    wrapped = ((angle + 90.0) % 180.0) - 90.0
    if np.isclose(wrapped, -90.0, atol=1e-7):
        return 90.0
    if np.isclose(wrapped, 0.0, atol=1e-7):
        return 0.0
    return round(float(wrapped), 6)


def compute_reduced_stiffness(material: CompositeMaterial) -> np.ndarray:
    """Compute the 3x3 orthotropic lamina reduced stiffness matrix [Q] in Pa."""
    nu21 = material.nu21
    denom = 1.0 - material.nu12 * nu21
    q11 = material.E1 / denom
    q22 = material.E2 / denom
    q12 = material.nu12 * material.E2 / denom
    q66 = material.G12
    return np.array(
        [
            [q11, q12, 0.0],
            [q12, q22, 0.0],
            [0.0, 0.0, q66],
        ],
        dtype=np.float64,
    )


def compute_transformed_stiffness(Q: np.ndarray, angles_deg: np.ndarray) -> np.ndarray:
    """Compute vectorized [Q_bar] matrices of shape (..., 3, 3) for angles in degrees."""
    theta = np.deg2rad(angles_deg)
    c = np.cos(theta)
    s = np.sin(theta)
    c2 = c * c
    s2 = s * s
    c4 = c2 * c2
    s4 = s2 * s2
    s2c2 = s2 * c2
    sc3 = s * c2 * c
    s3c = s2 * s * c

    q11 = Q[0, 0]
    q12 = Q[0, 1]
    q22 = Q[1, 1]
    q66 = Q[2, 2]

    qb11 = q11 * c4 + 2.0 * (q12 + 2.0 * q66) * s2c2 + q22 * s4
    qb12 = (q11 + q22 - 4.0 * q66) * s2c2 + q12 * (s4 + c4)
    qb22 = q11 * s4 + 2.0 * (q12 + 2.0 * q66) * s2c2 + q22 * c4
    qb16 = (q11 - q12 - 2.0 * q66) * sc3 + (q12 - q22 + 2.0 * q66) * s3c
    qb26 = (q11 - q12 - 2.0 * q66) * s3c + (q12 - q22 + 2.0 * q66) * sc3
    qb66 = (q11 + q22 - 2.0 * q12 - 2.0 * q66) * s2c2 + q66 * (s4 + c4)

    q_bar = np.empty(angles_deg.shape + (3, 3), dtype=np.float64)
    q_bar[..., 0, 0] = qb11
    q_bar[..., 0, 1] = qb12
    q_bar[..., 1, 0] = qb12
    q_bar[..., 0, 2] = qb16
    q_bar[..., 2, 0] = qb16
    q_bar[..., 1, 1] = qb22
    q_bar[..., 1, 2] = qb26
    q_bar[..., 2, 1] = qb26
    q_bar[..., 2, 2] = qb66
    return q_bar


def compute_strain_transform(angles_deg: np.ndarray) -> np.ndarray:
    """Compute vectorized engineering strain transformation [T_eps] from (x,y) to (1,2)."""
    theta = np.deg2rad(angles_deg)
    c = np.cos(theta)
    s = np.sin(theta)
    c2 = c * c
    s2 = s * s
    sc = s * c

    T_eps = np.empty(angles_deg.shape + (3, 3), dtype=np.float64)
    T_eps[..., 0, 0] = c2
    T_eps[..., 0, 1] = s2
    T_eps[..., 0, 2] = sc
    T_eps[..., 1, 0] = s2
    T_eps[..., 1, 1] = c2
    T_eps[..., 1, 2] = -sc
    T_eps[..., 2, 0] = -2.0 * sc
    T_eps[..., 2, 1] = 2.0 * sc
    T_eps[..., 2, 2] = c2 - s2
    return T_eps


def tsai_wu_coefficients(material: CompositeMaterial) -> tuple[float, float, float, float, float, float]:
    """Return Tsai-Wu coefficients (F1, F2, F11, F22, F66, F12) using Tsai-Hahn interaction."""
    F1 = (1.0 / material.Xt) - (1.0 / material.Xc)
    F2 = (1.0 / material.Yt) - (1.0 / material.Yc)
    F11 = 1.0 / (material.Xt * material.Xc)
    F22 = 1.0 / (material.Yt * material.Yc)
    F66 = 1.0 / (material.S * material.S)
    F12 = -0.5 * float(np.sqrt(F11 * F22))
    return F1, F2, F11, F22, F66, F12


def _evaluate_tsai_wu_and_rf(
    stresses_local: np.ndarray,
    coeffs: tuple[float, float, float, float, float, float],
) -> tuple[np.ndarray, np.ndarray]:
    """Vectorized evaluation of Tsai-Wu Failure Index and Reserve Factor.

    Args:
        stresses_local: Array of shape (..., 3) with [sigma_1, sigma_2, tau_12] in Pa.
        coeffs: (F1, F2, F11, F22, F66, F12).

    Returns:
        (tsai_wu_index, reserve_factor) arrays matching stresses_local.shape[:-1].
    """
    F1, F2, F11, F22, F66, F12 = coeffs
    s1 = stresses_local[..., 0]
    s2 = stresses_local[..., 1]
    t12 = stresses_local[..., 2]

    B_lin = F1 * s1 + F2 * s2
    A_quad = F11 * s1 * s1 + F22 * s2 * s2 + F66 * t12 * t12 + 2.0 * F12 * s1 * s2
    fi = A_quad + B_lin

    disc = np.maximum(B_lin * B_lin + 4.0 * A_quad, 0.0)
    rf = np.where(
        A_quad > 1e-30,
        (-B_lin + np.sqrt(disc)) / np.where(A_quad > 1e-30, 2.0 * A_quad, 1.0),
        np.inf,
    )
    return fi, rf


def compute_abd_matrices(
    layup_deg: Sequence[float] | np.ndarray,
    material: CompositeMaterial,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Compute [Q], [Q_bar], [A], [B], [D] for a single laminate."""
    angles = np.asarray(layup_deg, dtype=np.float64)
    if angles.ndim != 1 or angles.size == 0:
        raise ValueError("layup_deg must be a non-empty 1D sequence of ply angles.")

    n_plies = angles.size
    t = material.ply_thickness
    total_h = n_plies * t

    z_edges = np.linspace(-0.5 * total_h, 0.5 * total_h, n_plies + 1, dtype=np.float64)
    z_bot = z_edges[:-1]
    z_top = z_edges[1:]

    Q = compute_reduced_stiffness(material)
    Q_bar = compute_transformed_stiffness(Q, angles)

    dz1 = z_top - z_bot
    dz2 = 0.5 * (z_top * z_top - z_bot * z_bot)
    dz3 = (1.0 / 3.0) * (z_top**3 - z_bot**3)

    A = np.einsum("kij,k->ij", Q_bar, dz1)
    B = np.einsum("kij,k->ij", Q_bar, dz2)
    D = np.einsum("kij,k->ij", Q_bar, dz3)
    return Q, Q_bar, A, B, D


def solve_clt(
    layup_deg: Sequence[float] | np.ndarray,
    material: CompositeMaterial,
    N: Sequence[float] | np.ndarray = (0.0, 0.0, 0.0),
    M: Sequence[float] | np.ndarray = (0.0, 0.0, 0.0),
) -> CLTResult:
    """Solve Classical Lamination Theory for a single laminate under (N, M) loading.

    Args:
        layup_deg: Sequence of ply fiber orientations in degrees (bottom to top).
        material: CompositeMaterial instance.
        N: In-plane force resultants [Nx, Ny, Nxy] in N/m.
        M: Bending/twisting moment resultants [Mx, My, Mxy] in N*m/m.

    Returns:
        CLTResult with stiffness matrices, strains, ply stresses, Tsai-Wu indices,
        Reserve Factor, Failure Load Capacity, and normalized weight.
    """
    angles = np.asarray(layup_deg, dtype=np.float64)
    N_vec = np.asarray(N, dtype=np.float64)
    M_vec = np.asarray(M, dtype=np.float64)
    if N_vec.shape != (3,) or M_vec.shape != (3,):
        raise ValueError("N and M must each have shape (3,).")

    n_plies = angles.size
    t = material.ply_thickness
    total_h = n_plies * t
    z_edges = np.linspace(-0.5 * total_h, 0.5 * total_h, n_plies + 1, dtype=np.float64)
    z_bot = z_edges[:-1]
    z_top = z_edges[1:]
    z_mid = 0.5 * (z_bot + z_top)

    Q, _, A, B, D = compute_abd_matrices(angles, material)
    ABD = np.block([[A, B], [B, D]])
    load_vec = np.concatenate([N_vec, M_vec])

    sol = np.linalg.solve(ABD, load_vec)
    eps0 = sol[:3]
    kappa = sol[3:]

    T_eps = compute_strain_transform(angles)  # (N, 3, 3)

    # Local stresses at midplane, bottom, and top of every ply.
    # Because Tsai-Wu is convex and strain varies linearly across each ply,
    # the ply-wise extreme failure index occurs at either z_bot or z_top.
    eps_mid = eps0[None, :] + z_mid[:, None] * kappa[None, :]
    eps_bot = eps0[None, :] + z_bot[:, None] * kappa[None, :]
    eps_top = eps0[None, :] + z_top[:, None] * kappa[None, :]

    local_eps_mid = np.einsum("kij,kj->ki", T_eps, eps_mid)
    local_eps_bot = np.einsum("kij,kj->ki", T_eps, eps_bot)
    local_eps_top = np.einsum("kij,kj->ki", T_eps, eps_top)

    ply_stresses_mid = local_eps_mid @ Q.T
    ply_stresses_bot = local_eps_bot @ Q.T
    ply_stresses_top = local_eps_top @ Q.T

    coeffs = tsai_wu_coefficients(material)
    fi_bot, rf_bot = _evaluate_tsai_wu_and_rf(ply_stresses_bot, coeffs)
    fi_top, rf_top = _evaluate_tsai_wu_and_rf(ply_stresses_top, coeffs)

    ply_tsai_wu = np.maximum(fi_bot, fi_top)
    ply_reserve_factors = np.minimum(rf_bot, rf_top)

    critical_idx = int(np.argmax(ply_tsai_wu))
    max_tsai_wu = float(ply_tsai_wu[critical_idx])
    reserve_factor = float(np.min(ply_reserve_factors))

    n_norm = float(np.linalg.norm(N_vec))
    failure_load_capacity = float(reserve_factor * n_norm) if np.isfinite(reserve_factor) else 0.0

    # Effective in-plane engineering constants using equivalent compliance [A_eff^-1]
    A_inv = np.linalg.inv(A)
    effective_Ex = float(1.0 / (total_h * A_inv[0, 0]))
    effective_Ey = float(1.0 / (total_h * A_inv[1, 1]))
    effective_Gxy = float(1.0 / (total_h * A_inv[2, 2]))
    effective_nuxy = float(-A_inv[0, 1] / A_inv[0, 0])

    areal_density = float(material.density * total_h)
    normalized_weight = float(areal_density / REFERENCE_AREAL_DENSITY_KG_M2)

    return CLTResult(
        layup_deg=tuple(float(a) for a in angles),
        material_name=material.name,
        num_plies=n_plies,
        total_thickness=float(total_h),
        areal_density=areal_density,
        normalized_weight=normalized_weight,
        Q=Q,
        A=A,
        B=B,
        D=D,
        ABD=ABD,
        midplane_strains=eps0,
        curvatures=kappa,
        ply_stresses_local=ply_stresses_mid,
        ply_tsai_wu=ply_tsai_wu,
        ply_reserve_factors=ply_reserve_factors,
        max_tsai_wu=max_tsai_wu,
        critical_ply_index=critical_idx,
        reserve_factor=reserve_factor,
        failure_load_capacity=failure_load_capacity,
        effective_Ex=effective_Ex,
        effective_Ey=effective_Ey,
        effective_Gxy=effective_Gxy,
        effective_nuxy=effective_nuxy,
        max_B_norm=float(np.max(np.abs(B))),
    )


def solve_clt_batch(
    layups_deg: np.ndarray,
    material: CompositeMaterial,
    N_batch: np.ndarray,
    M_batch: np.ndarray | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized batch CLT solver for B laminates of equal ply count N_plies.

    Args:
        layups_deg: Array of shape (B, N_plies) in degrees.
        material: CompositeMaterial shared across the batch.
        N_batch: Array of shape (B, 3) [Nx, Ny, Nxy] in N/m.
        M_batch: Optional array of shape (B, 3) [Mx, My, Mxy] in N*m/m.

    Returns:
        Tuple of 1D arrays of shape (B,):
        - max_tsai_wu
        - reserve_factor
        - failure_load_capacity (N/m)
    """
    angles = np.asarray(layups_deg, dtype=np.float64)
    N_arr = np.asarray(N_batch, dtype=np.float64)
    batch_size, n_plies = angles.shape
    M_arr = np.zeros((batch_size, 3), dtype=np.float64) if M_batch is None else np.asarray(M_batch, dtype=np.float64)

    t = material.ply_thickness
    total_h = n_plies * t
    z_edges = np.linspace(-0.5 * total_h, 0.5 * total_h, n_plies + 1, dtype=np.float64)
    z_bot = z_edges[:-1]
    z_top = z_edges[1:]

    Q = compute_reduced_stiffness(material)
    Q_bar = compute_transformed_stiffness(Q, angles)  # (B, N_plies, 3, 3)

    dz1 = z_top - z_bot
    dz2 = 0.5 * (z_top * z_top - z_bot * z_bot)
    dz3 = (1.0 / 3.0) * (z_top**3 - z_bot**3)

    A = np.einsum("bkij,k->bij", Q_bar, dz1)
    B_mat = np.einsum("bkij,k->bij", Q_bar, dz2)
    D = np.einsum("bkij,k->bij", Q_bar, dz3)

    ABD = np.zeros((batch_size, 6, 6), dtype=np.float64)
    ABD[:, :3, :3] = A
    ABD[:, :3, 3:] = B_mat
    ABD[:, 3:, :3] = B_mat
    ABD[:, 3:, 3:] = D

    loads = np.concatenate([N_arr, M_arr], axis=1)  # (B, 6)
    sol = np.linalg.solve(ABD, loads[..., None])[..., 0]
    eps0 = sol[:, :3]
    kappa = sol[:, 3:]

    T_eps = compute_strain_transform(angles)  # (B, N_plies, 3, 3)
    eps_bot = eps0[:, None, :] + z_bot[None, :, None] * kappa[:, None, :]
    eps_top = eps0[:, None, :] + z_top[None, :, None] * kappa[:, None, :]

    local_eps_bot = np.einsum("bkij,bkj->bki", T_eps, eps_bot)
    local_eps_top = np.einsum("bkij,bkj->bki", T_eps, eps_top)

    stresses_bot = local_eps_bot @ Q.T
    stresses_top = local_eps_top @ Q.T

    coeffs = tsai_wu_coefficients(material)
    fi_bot, rf_bot = _evaluate_tsai_wu_and_rf(stresses_bot, coeffs)
    fi_top, rf_top = _evaluate_tsai_wu_and_rf(stresses_top, coeffs)

    ply_fi = np.maximum(fi_bot, fi_top)
    ply_rf = np.minimum(rf_bot, rf_top)

    max_tsai_wu = np.max(ply_fi, axis=1)
    reserve_factor = np.min(ply_rf, axis=1)
    n_norms = np.linalg.norm(N_arr, axis=1)
    failure_load_capacity = np.where(np.isfinite(reserve_factor), reserve_factor * n_norms, 0.0)
    return max_tsai_wu, reserve_factor, failure_load_capacity


def validate_layup(
    layup_deg: Sequence[float] | np.ndarray,
    material: CompositeMaterial = T300_5208,
    max_contiguous: int = 4,
    symmetry_tol: float = 1e-6,
) -> LayupValidationResult:
    """Validate Symmetric ([B]==0), Balanced (+theta/-theta), and Max Contiguous Plies rules."""
    angles = [_normalize_angle_deg(float(a)) for a in layup_deg]
    if not angles:
        raise ValueError("Layup cannot be empty.")

    _, _, A, B, _ = compute_abd_matrices(angles, material)
    max_B_norm = float(np.max(np.abs(B)))
    max_A_norm = float(np.max(np.abs(A)))
    b_scale = max(max_A_norm * len(angles) * material.ply_thickness, 1.0)
    b_is_zero = (max_B_norm / b_scale) < 1e-10

    n = len(angles)
    angle_symmetric = all(abs(angles[i] - angles[n - 1 - i]) <= symmetry_tol for i in range(n // 2))
    is_symmetric = angle_symmetric and b_is_zero

    # Balanced check: for every off-axis 0 < |theta| < 90, count(+theta) == count(-theta)
    counts: dict[float, int] = {}
    for a in angles:
        counts[a] = counts.get(a, 0) + 1

    unbalanced_angles: list[float] = []
    for a, cnt in counts.items():
        if abs(a) > symmetry_tol and abs(abs(a) - 90.0) > symmetry_tol:
            if counts.get(-a, 0) != cnt:
                unbalanced_angles.append(a)

    max_A16_A26_norm = float(max(abs(A[0, 2]), abs(A[1, 2])))
    is_balanced = len(unbalanced_angles) == 0 and (max_A16_A26_norm / max(max_A_norm, 1.0)) < 1e-10

    # Max contiguous identical plies check
    max_run = 1
    current_run = 1
    for i in range(1, n):
        if abs(angles[i] - angles[i - 1]) <= symmetry_tol:
            current_run += 1
            max_run = max(max_run, current_run)
        else:
            current_run = 1
    respects_contiguous = max_run <= max_contiguous

    violations: list[str] = []
    if not is_symmetric:
        violations.append(
            f"Layup is not symmetric (max |B_ij| = {max_B_norm:.3e} N != 0)."
        )
    if not is_balanced:
        violations.append(
            f"Layup is not balanced: unmatched off-axis angles {sorted(set(unbalanced_angles))} "
            f"(max |A16, A26| = {max_A16_A26_norm:.3e} N/m)."
        )
    if not respects_contiguous:
        violations.append(
            f"Contiguous ply run of {max_run} exceeds maximum allowed {max_contiguous}."
        )

    return LayupValidationResult(
        is_valid=is_symmetric and is_balanced and respects_contiguous,
        is_symmetric=is_symmetric,
        is_balanced=is_balanced,
        respects_max_contiguous=respects_contiguous,
        max_contiguous_found=max_run,
        max_contiguous_limit=max_contiguous,
        max_B_norm=max_B_norm,
        max_A16_A26_norm=max_A16_A26_norm,
        violations=tuple(violations),
    )
