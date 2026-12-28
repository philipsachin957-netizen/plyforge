export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export const WS_BASE_URL = (
  process.env.NEXT_PUBLIC_WS_URL ||
  (process.env.NEXT_PUBLIC_API_URL
    ? API_BASE_URL.replace(/^http/, "ws")
    : "ws://127.0.0.1:8000")
).replace(/\/+$/, "");

export interface PlyTableRow {
  ply_number: number;
  angle_deg: number;
  z_mid_mm: number;
  sigma_1_mpa: number;
  sigma_2_mpa: number;
  tau_12_mpa: number;
  tsai_wu_index: number;
  reserve_factor: number | null;
  is_critical: boolean;
  status: "SAFE" | "CRITICAL" | "FAIL";
}

export interface ABDMatrices {
  A: number[][];
  B: number[][];
  D: number[][];
}

export interface BaselineComparison {
  baseline_layup: number[];
  baseline_layup_notation: string;
  baseline_num_plies: number;
  baseline_normalized_weight: number;
  baseline_areal_density_kg_m2: number;
  baseline_failure_load_capacity: number;
  baseline_failure_load_capacity_kn_m: number;
  baseline_max_tsai_wu: number;
  baseline_feasible: boolean;
  lightest_feasible_qi_num_plies?: number;
  min_weight_savings_pct?: number;
  weight_savings_pct: number;
  failure_load_gain_pct: number;
  same_ply_qi_failure_load_gain_pct: number;
  knee_load_to_weight_ratio_kn_m_per_kg: number;
  baseline_load_to_weight_ratio_kn_m_per_kg: number;
  load_to_weight_gain_pct: number;
}

export interface LayupValidation {
  is_valid: boolean;
  is_symmetric: boolean;
  is_balanced: boolean;
  respects_max_contiguous: boolean;
  max_contiguous_found: number;
  max_B_norm: number;
  violations: string[];
}

export interface ParetoPoint {
  layup: number[];
  layup_notation: string;
  num_plies: number;
  total_thickness_mm: number;
  areal_density_kg_m2: number;
  normalized_weight: number;
  failure_load_capacity: number;
  failure_load_capacity_kn_m: number;
  max_tsai_wu: number;
  reserve_factor: number;
  critical_ply_index: number;
  effective_Ex_gpa: number;
  effective_Ey_gpa: number;
  effective_Gxy_gpa: number;
  effective_nuxy: number;
  load_to_weight_ratio_kn_m_per_kg: number;
  feasible: boolean;
  is_knee?: boolean;
  validation: LayupValidation;
  abd_matrices?: ABDMatrices;
  ply_table?: PlyTableRow[];
  baseline_comparison?: BaselineComparison;
}

export interface DominatedPoint {
  layup_notation: string;
  num_plies: number;
  normalized_weight: number;
  failure_load_capacity: number;
  failure_load_capacity_kn_m: number;
  max_tsai_wu: number;
  feasible: boolean;
}

export interface OptimizationProgressEvent {
  type: "progress";
  generation: number;
  total_generations: number;
  elapsed_ms: number;
  solver_mode: string;
  pareto_preview: Array<{
    layup: number[];
    layup_notation: string;
    num_plies: number;
    normalized_weight: number;
    failure_load_capacity: number;
    failure_load_capacity_kn_m: number;
    max_tsai_wu: number;
    feasible: boolean;
  }>;
}

export interface OptimizationCompleteEvent {
  type: "complete";
  solver_mode: string;
  routing_reason: string;
  elapsed_ms: number;
  generations_run: number;
  pop_size: number;
  pareto_front: ParetoPoint[];
  dominated_points?: DominatedPoint[];
  knee_point: ParetoPoint;
  abd_matrices: ABDMatrices;
  ply_table: PlyTableRow[];
  baseline_comparison: BaselineComparison;
  validation: LayupValidation;
  loads: {
    Nx: number;
    Ny: number;
    Nxy: number;
    Mx: number;
    My: number;
    Mxy: number;
  };
  material: {
    name: string;
    material_id: number;
    E1_gpa: number;
    E2_gpa: number;
    G12_gpa: number;
    nu12: number;
    ply_thickness_mm: number;
    density_kg_m3: number;
  };
}

export interface ParitySample {
  sample_id: number;
  material: string;
  num_plies: number;
  actual_capacity_kn_m: number;
  predicted_capacity_kn_m: number;
  actual_tsai_wu: number;
  predicted_tsai_wu: number;
}

export interface CaseStudy {
  id: string;
  title: string;
  description: string;
  material: string;
  solver_mode: string;
  elapsed_ms: number;
  loads: {
    Nx: number;
    Ny: number;
    Nxy: number;
    Mx: number;
    My: number;
    Mxy: number;
  };
  ai_optimal: {
    layup_notation: string;
    layup: number[];
    num_plies: number;
    normalized_weight: number;
    failure_load_capacity_kn_m: number;
    max_tsai_wu: number;
    load_to_weight_ratio_kn_m_per_kg: number;
  };
  quasi_isotropic: {
    layup_notation: string;
    num_plies: number;
    normalized_weight: number;
    failure_load_capacity_kn_m: number;
    max_tsai_wu: number;
    load_to_weight_ratio_kn_m_per_kg: number;
  };
  deltas: {
    weight_savings_pct: number;
    failure_load_gain_pct: number;
    same_ply_qi_failure_load_gain_pct: number;
    load_to_weight_gain_pct: number;
  };
}

export interface BenchmarksPayload {
  dataset: {
    total_samples: number;
    train_samples: number;
    val_samples: number;
    materials: string[];
    ply_counts: number[];
  };
  training: {
    device: string;
    epochs: number;
    batch_size: number;
    train_time_seconds: number;
    parameter_count: number;
  };
  validation_metrics: {
    overall_r2: number;
    failure_load_capacity_r2: number;
    failure_load_capacity_mae_n_per_m: number;
    failure_load_capacity_mae_kn_per_m: number;
    max_tsai_wu_r2: number;
    max_tsai_wu_mae: number;
  };
  inference_benchmark_per_1000: {
    exact_clt_sequential_ms: number;
    exact_clt_vectorized_ms: number;
    pytorch_mlp_cpu_ms: number;
    speedup_vs_exact_clt_sequential: number;
    speedup_vs_exact_clt_vectorized: number;
  };
  case_studies: CaseStudy[];
  parity_samples: ParitySample[];
}
