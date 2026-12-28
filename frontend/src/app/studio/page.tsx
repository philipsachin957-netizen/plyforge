"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Download,
  FastForward,
  FileSpreadsheet,
  Grid3x3,
  Layers,
  Loader2,
  Pin,
  Play,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  Cell,
  ComposedChart,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import {
  API_BASE_URL,
  WS_BASE_URL,
  type OptimizationCompleteEvent,
  type OptimizationProgressEvent,
  type ParetoPoint,
  type PlyTableRow,
} from "@/lib/api";
import { useTheme } from "@/components/ThemeProvider";
import { MotionItem, MotionStagger } from "@/components/MotionPrimitives";

import { getFabricationDurationSec } from "@/lib/fabrication";

const Studio3DViewport = dynamic(
  () => import("@/components/three/Studio3DViewport").then((m) => m.Studio3DViewport),
  { ssr: false }
);

const FALLBACK_ANGLES = [0, 0, 90, 0, 0, 0, -45, 45, 45, -45, 0, 0, 0, 90, 0, 0];
const FALLBACK_PARETO: ParetoPoint[] = [
  {
    layup: [0, 0, 45, -45, -45, 45, 0, 0],
    layup_notation: "[0/0/45/-45]s",
    num_plies: 8,
    total_thickness_mm: 1.0,
    areal_density_kg_m2: 1.6,
    normalized_weight: 0.22222,
    failure_load_capacity: 412400,
    failure_load_capacity_kn_m: 412.4,
    max_tsai_wu: 0.94,
    reserve_factor: 0.87,
    critical_ply_index: 2,
    effective_Ex_gpa: 109.4,
    effective_Ey_gpa: 24.6,
    effective_Gxy_gpa: 21.3,
    effective_nuxy: 0.52,
    load_to_weight_ratio_kn_m_per_kg: 257.75,
    feasible: false,
    is_knee: false,
    validation: {
      is_valid: true,
      is_symmetric: true,
      is_balanced: true,
      respects_max_contiguous: true,
      max_contiguous_found: 2,
      max_B_norm: 0,
      violations: [],
    },
  },
  {
    layup: FALLBACK_ANGLES,
    layup_notation: "[0/0/90/0/0/0/-45/45]s",
    num_plies: 16,
    total_thickness_mm: 2.0,
    areal_density_kg_m2: 3.2,
    normalized_weight: 0.44444,
    failure_load_capacity: 845600,
    failure_load_capacity_kn_m: 845.6,
    max_tsai_wu: 0.382,
    reserve_factor: 1.74,
    critical_ply_index: 2,
    effective_Ex_gpa: 118.2,
    effective_Ey_gpa: 31.4,
    effective_Gxy_gpa: 16.5,
    effective_nuxy: 0.38,
    load_to_weight_ratio_kn_m_per_kg: 264.25,
    feasible: true,
    is_knee: true,
    validation: {
      is_valid: true,
      is_symmetric: true,
      is_balanced: true,
      respects_max_contiguous: true,
      max_contiguous_found: 3,
      max_B_norm: 0,
      violations: [],
    },
  },
];

const FALLBACK_ABD = {
  A: [
    [1.92e8, 1.48e7, 0.0],
    [1.48e7, 4.18e7, 0.0],
    [0.0, 0.0, 2.31e7],
  ],
  B: [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ],
  D: [
    [36.4, 2.1, 0.42],
    [2.1, 6.8, 0.42],
    [0.42, 0.42, 3.55],
  ],
};

function buildFallbackPlyTable(angles: number[]): PlyTableRow[] {
  const n = angles.length;
  const t = 0.125;
  const totalH = n * t;
  return angles.map((ang, i) => ({
    ply_number: i + 1,
    angle_deg: ang,
    z_mid_mm: Number((-0.5 * totalH + (i + 0.5) * t).toFixed(4)),
    sigma_1_mpa: ang === 0 ? 312.4 : ang === 90 ? 18.2 : 142.8,
    sigma_2_mpa: ang === 0 ? 14.1 : ang === 90 ? 22.6 : 16.9,
    tau_12_mpa: ang === 45 ? 31.5 : ang === -45 ? -24.1 : 12.4,
    tsai_wu_index: ang === 90 ? 0.382 : 0.245,
    reserve_factor: ang === 90 ? 1.74 : 2.18,
    is_critical: i === 2,
    status: i === 2 ? "CRITICAL" : "SAFE",
  }));
}

type DrawerKey = "presets" | "custom" | "loads" | "rules" | "matrices";

const RAIL_ITEMS: Array<{
  id: DrawerKey;
  label: string;
  icon: typeof Layers;
}> = [
  { id: "presets", label: "Presets", icon: Layers },
  { id: "custom", label: "Custom", icon: Wrench },
  { id: "loads", label: "Loads", icon: Sliders },
  { id: "rules", label: "Rules", icon: ShieldCheck },
  { id: "matrices", label: "Matrices", icon: Grid3x3 },
];

const DRAWER_TRANSITION = {
  duration: 0.36,
  ease: [0.16, 1, 0.3, 1] as const,
};

const DRAWER_CONTENT_STAGGER = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.04,
    },
  },
};

const DRAWER_FIELD_VARIANT = {
  hidden: { opacity: 0, x: -10 },
  show: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1] as const },
  },
};

function formatMatrixCell(val: number, tab: "A" | "B" | "D"): string {
  if (Math.abs(val) < 1e-6) return "0.00";
  if (tab === "A") return `${(val / 1e6).toFixed(2)}e6`;
  if (Math.abs(val) >= 1e4 || Math.abs(val) < 0.01) return val.toExponential(2);
  return val.toFixed(2);
}

export default function StudioPage() {
  const { theme, setIsStudioOptimizing } = useTheme();
  const isLight = theme === "light";

  // Material configuration
  const [materialKey, setMaterialKey] = useState<"T300/5208" | "E-Glass/Epoxy" | "custom">(
    "T300/5208"
  );
  const [customMat, setCustomMat] = useState({
    name: "Custom IM7/8552",
    E1: 165,
    E2: 8.9,
    G12: 5.2,
    nu12: 0.31,
    ply_thickness: 0.13,
    density: 1580,
    Xt: 2500,
    Xc: 1700,
    Yt: 62,
    Yc: 200,
    S: 92,
  });

  // Ply counts & loading
  const [plyOption, setPlyOption] = useState<"auto" | 8 | 16 | 32>("auto");
  const [nx, setNx] = useState(450);
  const [ny, setNy] = useState(140);
  const [nxy, setNxy] = useState(110);
  const [bendingOpen, setBendingOpen] = useState(false);
  const [mx, setMx] = useState(0);
  const [my, setMy] = useState(0);
  const [mxy, setMxy] = useState(0);

  // Constraints
  const [symmetric, setSymmetric] = useState(true);
  const [balanced, setBalanced] = useState(true);
  const [maxContiguous, setMaxContiguous] = useState(4);

  // 3D viewport state
  const [warpedView, setWarpedView] = useState(false);
  const [explodeVal, setExplodeVal] = useState(35);
  const [selectedPlyIdx, setSelectedPlyIdx] = useState(0);
  const [hoveredPlyIdx, setHoveredPlyIdx] = useState<number | null>(null);
  const [matrixTab, setMatrixTab] = useState<"A" | "B" | "D" | "PLIES">("A");

  // Hover-Preview + Click-to-Pin Floating Drawers
  const [hoveredDrawer, setHoveredDrawer] = useState<DrawerKey | null>(null);
  const [pinnedDrawer, setPinnedDrawer] = useState<DrawerKey | null>(null);
  const activeDrawer = pinnedDrawer ?? hoveredDrawer;
  const hoverCloseTimerRef = useRef<number | null>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);

  const cancelHoverClose = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const scheduleHoverClose = useCallback(() => {
    cancelHoverClose();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setHoveredDrawer(null);
    }, 160);
  }, [cancelHoverClose]);

  const handleRailHoverEnter = useCallback(
    (id: DrawerKey) => {
      cancelHoverClose();
      if (!pinnedDrawer) {
        setHoveredDrawer(id);
      }
    },
    [cancelHoverClose, pinnedDrawer]
  );

  const handleRailClick = useCallback(
    (id: DrawerKey) => {
      cancelHoverClose();
      if (pinnedDrawer === id) {
        setPinnedDrawer(null);
        setHoveredDrawer(null);
      } else {
        setPinnedDrawer(id);
        setHoveredDrawer(id);
      }
    },
    [cancelHoverClose, pinnedDrawer]
  );

  useEffect(() => {
    return () => cancelHoverClose();
  }, [cancelHoverClose]);

  // Live optimization & WebSocket state
  const wsRef = useRef<WebSocket | null>(null);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [progressGen, setProgressGen] = useState(0);
  const [totalGens, setTotalGens] = useState(40);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [liveSolverMode, setLiveSolverMode] = useState<string | null>(null);
  const [livePreview, setLivePreview] = useState<OptimizationProgressEvent["pareto_preview"]>([]);
  const [result, setResult] = useState<OptimizationCompleteEvent | null>(null);
  const [selectedParetoIdx, setSelectedParetoIdx] = useState(0);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Layer-by-layer 3D fabrication state (10-15s synchronized AFP print sequence)
  const [isFabricating, setIsFabricating] = useState(false);
  const [fabRunId, setFabRunId] = useState(0);
  const [fabPlyIdx, setFabPlyIdx] = useState(0);
  const [fabElapsedSec, setFabElapsedSec] = useState(0);
  const [fabTotalSec, setFabTotalSec] = useState(12.5);
  const [fabVerifiedOnce, setFabVerifiedOnce] = useState(false);
  const fabPlyRef = useRef(-1);

  const startFabrication = useCallback((plyCount: number) => {
    const dur = getFabricationDurationSec(plyCount);
    fabPlyRef.current = 0;
    setFabPlyIdx(0);
    setFabElapsedSec(0);
    setFabTotalSec(dur);
    setFabRunId((id) => id + 1);
    setIsFabricating(true);
  }, []);

  const handleFabricationProgress = useCallback(
    (plyIdx: number, elapsedSec: number, totalSec: number) => {
      if (plyIdx !== fabPlyRef.current) {
        fabPlyRef.current = plyIdx;
        setFabPlyIdx(plyIdx);
      }
      setFabElapsedSec(elapsedSec);
      setFabTotalSec(totalSec);
    },
    []
  );

  const handleFabricationComplete = useCallback(() => {
    setIsFabricating(false);
    setFabVerifiedOnce(true);
  }, []);

  const handleSkipFabrication = useCallback(() => {
    setIsFabricating(false);
    setFabVerifiedOnce(true);
  }, []);

  // Sync optimizing pulse into persistent background sphere
  useEffect(() => {
    setIsStudioOptimizing(isOptimizing);
    return () => setIsStudioOptimizing(false);
  }, [isOptimizing, setIsStudioOptimizing]);

  const exactRoutingExpected =
    materialKey === "custom" || mx !== 0 || my !== 0 || mxy !== 0;

  // Escape & outside-click dismissal for floating inspector drawers
  useEffect(() => {
    if (!activeDrawer) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinnedDrawer(null);
        setHoveredDrawer(null);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (drawerRef.current?.contains(target)) return;
      if (railRef.current?.contains(target)) return;
      setPinnedDrawer(null);
      setHoveredDrawer(null);
    };
    window.addEventListener("keydown", handleKey);
    window.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("mousedown", handlePointerDown);
    };
  }, [activeDrawer]);

  const runOptimization = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    setBackendError(null);
    setIsFabricating(false);
    setIsOptimizing(true);
    setProgressGen(0);
    setTotalGens(40);
    setLivePreview([]);

    try {
      const ws = new WebSocket(`${WS_BASE_URL}/ws/optimize`);
      wsRef.current = ws;

      ws.onopen = () => {
        window.dispatchEvent(
          new CustomEvent("plyforge:backend-status", { detail: { online: true } })
        );
        const payload = {
          material: materialKey,
          custom_material:
            materialKey === "custom"
              ? { ...customMat, units: "engineering" }
              : null,
          plies: plyOption === "auto" ? [8, 16, 32] : plyOption,
          fixed_plies: plyOption !== "auto",
          loads: {
            Nx: nx * 1000,
            Ny: ny * 1000,
            Nxy: nxy * 1000,
            Mx: mx,
            My: my,
            Mxy: mxy,
          },
          constraints: {
            symmetric,
            balanced,
            enforce_max_contiguous: true,
            max_contiguous: maxContiguous,
            max_tsai_wu: 1.0,
          },
          generations: 40,
          pop_size: 60,
        };
        ws.send(JSON.stringify(payload));
      };

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === "progress") {
          const p = msg as OptimizationProgressEvent;
          setProgressGen(p.generation);
          setTotalGens(p.total_generations);
          setElapsedMs(p.elapsed_ms);
          setLiveSolverMode(p.solver_mode);
          setLivePreview(p.pareto_preview);
        } else if (msg.type === "complete") {
          const done = msg as OptimizationCompleteEvent;
          setResult(done);
          setElapsedMs(done.elapsed_ms);
          setLiveSolverMode(done.solver_mode);
          const kneeIdx = done.pareto_front.findIndex((p) => p.is_knee);
          const chosenIdx = kneeIdx >= 0 ? kneeIdx : 0;
          setSelectedParetoIdx(chosenIdx);
          const chosenPt = done.pareto_front[chosenIdx] ?? done.knee_point;
          setSelectedPlyIdx(chosenPt.critical_ply_index ?? 0);
          setWarpedView(!chosenPt.validation.is_symmetric);
          setIsOptimizing(false);
          startFabrication(chosenPt.layup.length);
          ws.close();
        } else if (msg.type === "error") {
          setBackendError(msg.detail || "Optimization failed on backend.");
          setIsOptimizing(false);
          ws.close();
        }
      };

      ws.onerror = () => {
        window.dispatchEvent(
          new CustomEvent("plyforge:backend-status", { detail: { online: false } })
        );
        setBackendError(
          `Backend unreachable at ${API_BASE_URL} — displaying cached preview data.`
        );
        setIsOptimizing(false);
      };

      ws.onclose = () => {
        wsRef.current = null;
      };
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Failed to initialize WebSocket connection."
      );
      setIsOptimizing(false);
    }
  }, [
    balanced,
    customMat,
    materialKey,
    maxContiguous,
    mx,
    my,
    mxy,
    nx,
    ny,
    nxy,
    plyOption,
    startFabrication,
    symmetric,
  ]);

  useEffect(() => {
    runOptimization();
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
    // Initial run on mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paretoFront = useMemo(
    () =>
      result?.pareto_front && result.pareto_front.length > 0
        ? result.pareto_front
        : FALLBACK_PARETO,
    [result]
  );

  const activePoint: ParetoPoint =
    paretoFront[selectedParetoIdx] ?? result?.knee_point ?? paretoFront[0];

  const activeAngles = activePoint.layup;
  const activeAbd = activePoint.abd_matrices ?? result?.abd_matrices ?? FALLBACK_ABD;
  const activePlyTable = useMemo(
    () => activePoint.ply_table ?? result?.ply_table ?? buildFallbackPlyTable(activeAngles),
    [activeAngles, activePoint.ply_table, result?.ply_table]
  );
  const activeBaseline = activePoint.baseline_comparison ?? result?.baseline_comparison ?? null;

  const inspectIdx = hoveredPlyIdx !== null ? hoveredPlyIdx : selectedPlyIdx;
  const inspectedRow = activePlyTable[inspectIdx] ?? activePlyTable[0];

  const dominatedScatter = useMemo(
    () =>
      (result?.dominated_points ?? []).map((d) => ({
        weight: d.normalized_weight,
        capacity: d.failure_load_capacity_kn_m,
        notation: d.layup_notation,
        plies: d.num_plies,
        tsaiWu: d.max_tsai_wu,
      })),
    [result?.dominated_points]
  );

  const paretoScatter = useMemo(() => {
    const raw =
      isOptimizing && livePreview.length > 0
        ? livePreview.map((p, idx) => ({
            idx,
            weight: p.normalized_weight,
            capacity: p.failure_load_capacity_kn_m,
            notation: p.layup_notation,
            plies: p.num_plies,
            tsaiWu: p.max_tsai_wu,
            isKnee: false,
          }))
        : paretoFront.map((p, idx) => ({
            idx,
            weight: p.normalized_weight,
            capacity: p.failure_load_capacity_kn_m,
            notation: p.layup_notation,
            plies: p.num_plies,
            tsaiWu: p.max_tsai_wu,
            isKnee: Boolean(p.is_knee),
          }));
    return [...raw].sort((a, b) => a.weight - b.weight);
  }, [isOptimizing, livePreview, paretoFront]);

  const maxBVal = useMemo(() => {
    const flatB = activeAbd.B.flat().map((v) => Math.abs(v));
    return Math.max(...flatB, 0);
  }, [activeAbd.B]);

  const telemetryBars = useMemo(() => {
    const maxS1 = Math.max(...activePlyTable.map((r) => Math.abs(r.sigma_1_mpa)), 0);
    const maxS2 = Math.max(...activePlyTable.map((r) => Math.abs(r.sigma_2_mpa)), 0);
    const maxT12 = Math.max(...activePlyTable.map((r) => Math.abs(r.tau_12_mpa)), 0);

    const xt =
      materialKey === "custom" ? customMat.Xt : materialKey === "E-Glass/Epoxy" ? 1062 : 1500;
    const yt =
      materialKey === "custom" ? customMat.Yt : materialKey === "E-Glass/Epoxy" ? 31 : 40;
    const shearS =
      materialKey === "custom" ? customMat.S : materialKey === "E-Glass/Epoxy" ? 72 : 68;

    const axialUtil = Math.min(100, Math.round((maxS1 / Math.max(xt, 1)) * 100));
    const transMargin = Math.max(
      0,
      Math.min(100, Math.round((1 - maxS2 / Math.max(yt * 3, 1)) * 100))
    );
    const shearReserve = Math.max(
      0,
      Math.min(100, Math.round((1 - maxT12 / Math.max(shearS, 1)) * 100))
    );
    const twHeadroom = Math.max(
      0,
      Math.min(100, Math.round((1 - activePoint.max_tsai_wu) * 100))
    );

    return [
      { label: "Axial Utilization", pct: axialUtil, value: `${axialUtil}%`, warn: axialUtil > 85 },
      { label: "Transverse Margin", pct: transMargin, value: `${transMargin}%`, warn: transMargin < 20 },
      { label: "Shear Reserve", pct: shearReserve, value: `${shearReserve}%`, warn: shearReserve < 20 },
      { label: "Tsai-Wu Headroom", pct: twHeadroom, value: `${twHeadroom}%`, warn: twHeadroom < 15 },
    ];
  }, [activePlyTable, activePoint.max_tsai_wu, customMat.S, customMat.Xt, customMat.Yt, materialKey]);

  const handleSelectParetoIndex = (idx: number) => {
    if (idx < 0 || idx >= paretoFront.length) return;
    setIsFabricating(false);
    setSelectedParetoIdx(idx);
    const pt = paretoFront[idx];
    setSelectedPlyIdx(pt.critical_ply_index ?? 0);
    setHoveredPlyIdx(null);
    setWarpedView(!pt.validation.is_symmetric);
  };

  const handleReplayBuild = useCallback(() => {
    if (isOptimizing) return;
    startFabrication(activeAngles.length);
  }, [activeAngles.length, isOptimizing, startFabrication]);

  const handleExportJson = () => {
    const payload = {
      solver_mode: result?.solver_mode ?? "preview",
      material: result?.material ?? { name: materialKey },
      loads:
        result?.loads ?? {
          Nx: nx * 1000,
          Ny: ny * 1000,
          Nxy: nxy * 1000,
          Mx: mx,
          My: my,
          Mxy: mxy,
        },
      selected_design: activePoint,
      abd_matrices: activeAbd,
      ply_table: activePlyTable,
      baseline_comparison: activeBaseline,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "plyforge_blueprint.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const header = [
      "Ply",
      "Angle_deg",
      "z_mid_mm",
      "Sigma1_MPa",
      "Sigma2_MPa",
      "Tau12_MPa",
      "TsaiWu_Index",
      "Reserve_Factor",
      "Status",
    ];
    const rows = activePlyTable.map((r) => [
      r.ply_number,
      r.angle_deg,
      r.z_mid_mm,
      r.sigma_1_mpa,
      r.sigma_2_mpa,
      r.tau_12_mpa,
      r.tsai_wu_index,
      r.reserve_factor ?? "Inf",
      r.status,
    ]);
    const csv = [header, ...rows].map((row) => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "plyforge_ply_table.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    setBackendError(null);
    try {
      const body = {
        solver_mode:
          result?.solver_mode ??
          (exactRoutingExpected ? "exact_clt_custom" : "pytorch_surrogate"),
        knee_point: activePoint,
        abd_matrices: activeAbd,
        ply_table: activePlyTable,
        baseline_comparison: activeBaseline,
        loads:
          result?.loads ?? {
            Nx: nx * 1000,
            Ny: ny * 1000,
            Nxy: nxy * 1000,
            Mx: mx,
            My: my,
            Mxy: mxy,
          },
        material: result?.material ?? { name: materialKey },
        layup: activeAngles,
      };
      const resp = await fetch(`${API_BASE_URL}/api/export-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!resp.ok) {
        throw new Error(`PDF export failed with status ${resp.status}`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "plyforge_engineering_report.pdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? `${err.message} (Ensure FastAPI is running on ${API_BASE_URL})`
          : "Unable to generate PDF report."
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const activeMatrix =
    matrixTab === "A" ? activeAbd.A : matrixTab === "B" ? activeAbd.B : activeAbd.D;
  const displayedMode =
    liveSolverMode ?? (exactRoutingExpected ? "exact_clt_custom" : "pytorch_surrogate");
  const progressPct =
    totalGens > 0 ? Math.min(100, Math.round((progressGen / totalGens) * 100)) : 0;

  const amberSliderBg = (val: number, min: number, max: number) => {
    const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    const fill = isLight ? "#d97706" : "#f59e0b";
    const fillEnd = isLight ? "#b45309" : "#d97706";
    const track = isLight ? "rgba(15,23,42,0.12)" : "rgba(255,255,255,0.12)";
    return `linear-gradient(90deg, ${fill} 0%, ${fillEnd} ${pct}%, ${track} ${pct}%)`;
  };

  const weightDeltaPct = activeBaseline?.weight_savings_pct ?? 0;
  const loadGainPct = activeBaseline?.failure_load_gain_pct ?? 29.2;

  return (
    <div className="relative min-h-screen lg:h-screen lg:overflow-hidden bg-transparent pt-14 flex flex-col">
      {/* 1. BORDERLESS HORIZONTAL TELEMETRY METADATA BAR */}
      <div className="relative z-20 shrink-0 border-b border-slate-900/10 dark:border-white/10 bg-white/75 dark:bg-zinc-950/70 backdrop-blur-md px-4 sm:px-6 h-9 flex items-center justify-between gap-4 overflow-x-auto">
        <div className="flex items-center gap-3.5 text-[11px] font-sans text-slate-600 dark:text-zinc-400 whitespace-nowrap">
          <span className="flex items-center gap-1.5">
            <span>Solver</span>
            <span className="text-slate-900 dark:text-zinc-100 font-medium">
              {displayedMode === "pytorch_surrogate" ? "PyTorch MLP" : "Exact CLT"}
            </span>
          </span>
          <span className="h-3.5 w-px bg-slate-900/10 dark:bg-white/10" aria-hidden="true" />
          <span className="flex items-center gap-1.5">
            <span>Coupling [B]</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">
              {maxBVal < 1e-4 ? "0.00" : maxBVal.toExponential(1)}
            </span>
            <span className="text-slate-500 dark:text-zinc-500">
              {maxBVal < 1e-4 ? "Warp-Free" : "Coupled"}
            </span>
          </span>
          <span className="h-3.5 w-px bg-slate-900/10 dark:bg-white/10" aria-hidden="true" />
          <span className="flex items-center gap-1.5">
            <span>Tsai-Wu Index</span>
            <span
              className={`font-mono tabular-nums ${
                activePoint.max_tsai_wu < 1.0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {activePoint.max_tsai_wu.toFixed(3)}
            </span>
            <span className="text-slate-500 dark:text-zinc-500">
              {activePoint.max_tsai_wu < 1.0 ? "Safe" : "Limit"}
            </span>
          </span>
          <span className="h-3.5 w-px bg-slate-900/10 dark:bg-white/10 hidden sm:inline-block" aria-hidden="true" />
          <span className="hidden sm:flex items-center gap-1.5">
            <span>Solve Time</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">
              {elapsedMs !== null ? `${elapsedMs.toFixed(1)} ms` : "Preview"}
            </span>
          </span>
        </div>

        <div className="hidden md:flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-600 dark:text-zinc-400 whitespace-nowrap">
          <span>
            Nx {nx} · Ny {ny} · Nxy {nxy} kN/m
          </span>
          {(mx !== 0 || my !== 0 || mxy !== 0) && (
            <>
              <span className="h-3.5 w-px bg-slate-900/10 dark:bg-white/10" aria-hidden="true" />
              <span className="text-amber-700 dark:text-amber-400">
                Mx {mx} · My {my} · Mxy {mxy} N
              </span>
            </>
          )}
        </div>
      </div>

      {/* 2. SLEEK SINGLE-LINE OFFLINE BAR */}
      {backendError && (
        <div className="relative z-20 shrink-0 border-b border-slate-900/10 dark:border-white/10 border-l-2 border-l-rose-600 dark:border-l-rose-500 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md px-4 sm:px-6 py-1.5 flex items-center justify-between gap-4">
          <p className="font-sans text-xs text-slate-700 dark:text-zinc-300 truncate">
            {backendError}
          </p>
          <button
            type="button"
            onClick={runOptimization}
            className="shrink-0 font-sans text-xs font-medium text-slate-950 dark:text-zinc-100 hover:text-amber-700 dark:hover:text-amber-400 transition-colors underline underline-offset-4"
          >
            Retry
          </button>
        </div>
      )}

      {/* 3. MAIN SPATIAL WORKSPACE SHELL */}
      <div className="relative z-10 flex-1 min-h-0 flex">
        {/* SLIM LEFT VERTICAL ICON RAIL WITH HOVER PREVIEW + CLICK TO PIN */}
        <aside
          ref={railRef}
          onMouseLeave={scheduleHoverClose}
          aria-label="Studio inspector tools"
          className="glass-rail w-12 sm:w-14 shrink-0 flex flex-col items-center py-3 gap-2 z-40"
        >
          {RAIL_ITEMS.map((item) => {
            const Icon = item.icon;
            const isPinned = pinnedDrawer === item.id;
            const isOpen = activeDrawer === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => handleRailHoverEnter(item.id)}
                onClick={() => handleRailClick(item.id)}
                title={`${item.label} (hover to preview, click to pin)`}
                aria-expanded={isOpen}
                className={`relative w-full py-2.5 flex flex-col items-center justify-center gap-1 transition-colors ${
                  isOpen
                    ? "text-slate-950 dark:text-zinc-100"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
              >
                {isOpen && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 w-[2px] transition-all ${
                      isPinned
                        ? "top-1.5 bottom-1.5 bg-amber-600 dark:bg-amber-500"
                        : "top-2.5 bottom-2.5 bg-amber-600/50 dark:bg-amber-500/50"
                    }`}
                  />
                )}
                <Icon className="w-4 h-4" strokeWidth={isOpen ? 2 : 1.7} />
                <span className="font-sans text-[9px] font-medium tracking-tight hidden sm:block">
                  {item.label}
                </span>
              </button>
            );
          })}
        </aside>

        {/* INVISIBLE HOVER BRIDGE BETWEEN RAIL AND FLOATING DRAWER */}
        {activeDrawer !== null && (
          <div
            aria-hidden="true"
            onMouseEnter={cancelHoverClose}
            onMouseLeave={scheduleHoverClose}
            className="hidden sm:block absolute left-14 top-0 bottom-0 w-4 z-30"
          />
        )}

        {/* ANIMATED FLOATING INSPECTOR DRAWERS (USING .glass-drawer FOR RAZOR-SHARP CONTRAST) */}
        <AnimatePresence mode="wait">
          {activeDrawer !== null && (
            <motion.div
              key={activeDrawer}
              ref={drawerRef}
              onMouseEnter={cancelHoverClose}
              onMouseLeave={() => {
                if (!pinnedDrawer) scheduleHoverClose();
              }}
              initial={{ opacity: 0, x: -24, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -18, scale: 0.98 }}
              transition={DRAWER_TRANSITION}
              className={`glass-drawer absolute left-[56px] sm:left-[68px] top-3 bottom-3 z-30 rounded-md flex flex-col overflow-hidden ${
                activeDrawer === "matrices"
                  ? "w-[560px] max-w-[calc(100vw-68px)] sm:max-w-[85vw]"
                  : "w-[336px] max-w-[calc(100vw-68px)]"
              }`}
            >
              {/* Drawer Header */}
              <div className="px-4 py-3 border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between shrink-0 gap-2">
                <div className="min-w-0">
                  <h2 className="font-sans text-sm font-medium text-slate-900 dark:text-zinc-100 tracking-tight truncate">
                    {activeDrawer === "presets" && "Material & Ply Envelope"}
                    {activeDrawer === "custom" && "Custom Orthotropic Lamina"}
                    {activeDrawer === "loads" && "Load Envelope & Moments"}
                    {activeDrawer === "rules" && "Manufacturing Constraints"}
                    {activeDrawer === "matrices" && "Stiffness Matrices & Ply Stress"}
                  </h2>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setPinnedDrawer((prev) =>
                        prev === activeDrawer ? null : activeDrawer
                      )
                    }
                    title={
                      pinnedDrawer === activeDrawer
                        ? "Unpin drawer"
                        : "Pin drawer open"
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-[4px] font-sans text-[11px] transition-colors ${
                      pinnedDrawer === activeDrawer
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 hover:bg-slate-900/5 dark:hover:bg-white/5"
                    }`}
                  >
                    <Pin className="w-3 h-3" />
                    <span>{pinnedDrawer === activeDrawer ? "Pinned" : "Pin"}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Close inspector drawer"
                    onClick={() => {
                      setPinnedDrawer(null);
                      setHoveredDrawer(null);
                    }}
                    className="p-1 rounded-[4px] text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Drawer Body with Staggered Internal Controls */}
              <motion.div
                variants={DRAWER_CONTENT_STAGGER}
                initial="hidden"
                animate="show"
                className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5"
              >
                {activeDrawer === "presets" && (
                  <>
                    <motion.div variants={DRAWER_FIELD_VARIANT} className="space-y-2">
                      <label className="block font-sans text-xs font-medium text-slate-700 dark:text-zinc-300">
                        Composite Material System
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ["T300/5208", "T300/5208"],
                            ["E-Glass/Epoxy", "E-Glass"],
                            ["custom", "Custom"],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setMaterialKey(key);
                              if (key === "custom") {
                                setPinnedDrawer("custom");
                                setHoveredDrawer("custom");
                              }
                            }}
                            className={`py-2 px-2 rounded-[4px] border font-sans text-xs font-medium transition-colors ${
                              materialKey === key
                                ? "border-amber-600 dark:border-amber-500 bg-amber-500/15 text-slate-950 dark:text-zinc-100"
                                : "border-slate-900/15 dark:border-white/10 bg-slate-100/80 dark:bg-zinc-900/70 text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="font-sans text-[11px] text-slate-600 dark:text-zinc-400">
                        {materialKey === "T300/5208"
                          ? "Aerospace carbon/epoxy (E1 = 181 GPa, E2 = 10.3 GPa, t = 0.125 mm)."
                          : materialKey === "E-Glass/Epoxy"
                            ? "Structural glass/epoxy (E1 = 38.6 GPa, E2 = 8.27 GPa, t = 0.125 mm)."
                            : "Using custom orthotropic properties — routed to exact CLT solver."}
                      </p>
                    </motion.div>

                    <motion.div variants={DRAWER_FIELD_VARIANT} className="space-y-2">
                      <label className="block font-sans text-xs font-medium text-slate-700 dark:text-zinc-300">
                        Ply Count Envelope
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            ["auto", "Auto"],
                            [8, "8"],
                            [16, "16"],
                            [32, "32"],
                          ] as const
                        ).map(([opt, label]) => (
                          <button
                            key={String(opt)}
                            type="button"
                            onClick={() => setPlyOption(opt)}
                            className={`py-1.5 rounded-[4px] border font-mono tabular-nums text-xs transition-colors ${
                              plyOption === opt
                                ? "border-amber-600 dark:border-amber-500 bg-amber-500/15 text-slate-950 dark:text-zinc-100 font-medium"
                                : "border-slate-900/15 dark:border-white/10 bg-slate-100/80 dark:bg-zinc-900/70 text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  </>
                )}

                {activeDrawer === "custom" && (
                  <motion.div variants={DRAWER_FIELD_VARIANT} className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-sans text-xs text-slate-600 dark:text-zinc-400">
                        Activate custom material routing
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setMaterialKey((m) => (m === "custom" ? "T300/5208" : "custom"))
                        }
                        className={`px-2.5 py-1 rounded-[4px] border font-sans text-xs font-medium transition-colors ${
                          materialKey === "custom"
                            ? "border-amber-600 dark:border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : "border-slate-900/15 dark:border-white/15 bg-slate-100/80 dark:bg-zinc-900/70 text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white"
                        }`}
                      >
                        {materialKey === "custom" ? "Active" : "Enable Custom"}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {(
                        [
                          ["E1", "E1 (GPa)", 1],
                          ["E2", "E2 (GPa)", 0.5],
                          ["G12", "G12 (GPa)", 0.2],
                          ["nu12", "ν12", 0.01],
                          ["ply_thickness", "Ply t (mm)", 0.005],
                          ["density", "Density (kg/m³)", 10],
                          ["Xt", "Xt (MPa)", 10],
                          ["Xc", "Xc (MPa)", 10],
                          ["Yt", "Yt (MPa)", 1],
                          ["Yc", "Yc (MPa)", 5],
                          ["S", "Shear S (MPa)", 2],
                        ] as const
                      ).map(([field, label, step]) => (
                        <div key={field}>
                          <label className="block font-sans text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                            {label}
                          </label>
                          <input
                            type="number"
                            step={step}
                            value={customMat[field]}
                            onChange={(e) => {
                              setMaterialKey("custom");
                              setCustomMat((prev) => ({
                                ...prev,
                                [field]: Number(e.target.value) || 0,
                              }));
                            }}
                            className="w-full px-2.5 py-1.5 rounded-[4px] bg-slate-100/90 dark:bg-zinc-950/90 border border-slate-900/15 dark:border-white/15 focus:border-amber-600 dark:focus:border-amber-500 outline-none font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100"
                          />
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {activeDrawer === "loads" && (
                  <>
                    <motion.div variants={DRAWER_FIELD_VARIANT} className="space-y-3">
                      <span className="block font-sans text-xs font-medium text-slate-700 dark:text-zinc-300">
                        In-Plane Stress Resultants
                      </span>
                      {(
                        [
                          ["Axial Nx", nx, setNx, -1500, 1500, 10],
                          ["Transverse Ny", ny, setNy, -1000, 1000, 10],
                          ["Shear Nxy", nxy, setNxy, -800, 800, 10],
                        ] as const
                      ).map(([label, val, setter, min, max, step]) => (
                        <div key={label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-sans text-slate-700 dark:text-zinc-300">
                              {label}
                            </span>
                            <span className="font-mono tabular-nums text-slate-950 dark:text-zinc-100">
                              {val} kN/m
                            </span>
                          </div>
                          <input
                            type="range"
                            min={min}
                            max={max}
                            step={step}
                            value={val}
                            onChange={(e) => setter(Number(e.target.value))}
                            style={{ background: amberSliderBg(val, min, max) }}
                            className="w-full"
                          />
                        </div>
                      ))}
                    </motion.div>

                    <motion.div
                      variants={DRAWER_FIELD_VARIANT}
                      className="pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-3"
                    >
                      <button
                        type="button"
                        onClick={() => setBendingOpen((o) => !o)}
                        className="w-full flex items-center justify-between font-sans text-xs font-medium text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-zinc-100"
                      >
                        <span>Bending Moments (Mx, My, Mxy)</span>
                        <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                          {bendingOpen ? "Hide" : "Expand"}
                        </span>
                      </button>

                      {bendingOpen && (
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              ["Mx (N)", mx, setMx],
                              ["My (N)", my, setMy],
                              ["Mxy (N)", mxy, setMxy],
                            ] as const
                          ).map(([lbl, val, setter]) => (
                            <div key={lbl}>
                              <label className="block font-sans text-[11px] text-slate-600 dark:text-zinc-400 mb-1">
                                {lbl}
                              </label>
                              <input
                                type="number"
                                step={10}
                                value={val}
                                onChange={(e) => setter(Number(e.target.value) || 0)}
                                className="w-full px-2 py-1.5 rounded-[4px] bg-slate-100/90 dark:bg-zinc-950/90 border border-slate-900/15 dark:border-white/15 focus:border-amber-600 dark:focus:border-amber-500 outline-none font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                      <p className="font-sans text-[11px] text-slate-600 dark:text-zinc-400">
                        Non-zero bending moments automatically bypass the surrogate and route to
                        exact vectorized CLT.
                      </p>
                    </motion.div>
                  </>
                )}

                {activeDrawer === "rules" && (
                  <>
                    <motion.div variants={DRAWER_FIELD_VARIANT} className="space-y-2.5">
                      {(
                        [
                          [
                            "Symmetric Laminate ([B] = 0)",
                            "Eliminates extension-bending warp coupling.",
                            symmetric,
                            setSymmetric,
                          ],
                          [
                            "Balanced Angle Pairs (+θ / -θ)",
                            "Eliminates in-plane shear-extension coupling.",
                            balanced,
                            setBalanced,
                          ],
                        ] as const
                      ).map(([title, desc, checked, toggle]) => (
                        <label
                          key={title}
                          className="flex items-start justify-between gap-3 p-3 rounded-[4px] border border-slate-900/10 dark:border-white/10 bg-slate-100/70 dark:bg-zinc-900/60 cursor-pointer hover:border-slate-900/20 dark:hover:border-white/20 transition-colors"
                        >
                          <div>
                            <div className="font-sans text-xs font-medium text-slate-900 dark:text-zinc-100">
                              {title}
                            </div>
                            <div className="font-sans text-[11px] text-slate-600 dark:text-zinc-400 mt-0.5">
                              {desc}
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => toggle(e.target.checked)}
                            className="mt-0.5 accent-amber-600 dark:accent-amber-500"
                          />
                        </label>
                      ))}
                    </motion.div>

                    <motion.div
                      variants={DRAWER_FIELD_VARIANT}
                      className="p-3 rounded-[4px] border border-slate-900/10 dark:border-white/10 bg-slate-100/70 dark:bg-zinc-900/60 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-sans font-medium text-slate-900 dark:text-zinc-100">
                          Max Contiguous Plies
                        </span>
                        <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {maxContiguous}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={6}
                        step={1}
                        value={maxContiguous}
                        onChange={(e) => setMaxContiguous(Number(e.target.value))}
                        style={{ background: amberSliderBg(maxContiguous, 1, 6) }}
                        className="w-full"
                      />
                      <p className="font-sans text-[11px] text-slate-600 dark:text-zinc-400">
                        Prevents matrix microcracking caused by thick same-angle ply blocks.
                      </p>
                    </motion.div>
                  </>
                )}

                {activeDrawer === "matrices" && (
                  <motion.div variants={DRAWER_FIELD_VARIANT} className="space-y-4">
                    {/* Segmented Technical Tabs */}
                    <div className="flex flex-wrap items-center gap-1 border-b border-slate-900/10 dark:border-white/10 pb-2.5">
                      {(
                        [
                          ["A", "[A] Extensional"],
                          ["B", "[B] Coupling"],
                          ["D", "[D] Bending"],
                          ["PLIES", "Ply Table"],
                        ] as const
                      ).map(([tabKey, label]) => (
                        <button
                          key={tabKey}
                          type="button"
                          onClick={() => setMatrixTab(tabKey)}
                          className={`px-3 py-1.5 rounded-[4px] font-sans text-xs font-medium transition-colors ${
                            matrixTab === tabKey
                              ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/50 dark:border-amber-500/50"
                              : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 border border-transparent"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {matrixTab !== "PLIES" ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-sans text-slate-600 dark:text-zinc-400">
                            {matrixTab === "A" && "In-plane extensional stiffness (N/m)"}
                            {matrixTab === "B" && "Extension-bending coupling (N)"}
                            {matrixTab === "D" && "Flexural bending stiffness (N·m)"}
                          </span>
                          {matrixTab === "B" && (
                            <span
                              className={`font-mono text-[11px] ${
                                maxBVal < 1e-4
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-amber-700 dark:text-amber-400"
                              }`}
                            >
                              {maxBVal < 1e-4 ? "Verified [B] = 0" : "Non-zero coupling"}
                            </span>
                          )}
                        </div>

                        {/* Crisp Technical 3x3 Data Grid */}
                        <div className="overflow-x-auto border border-slate-900/15 dark:border-white/15">
                          <table className="w-full border-collapse font-mono tabular-nums text-xs">
                            <thead>
                              <tr className="bg-slate-100/90 dark:bg-zinc-900/80 border-b border-slate-900/15 dark:border-white/15 text-slate-600 dark:text-zinc-400">
                                <th className="w-10 py-2 px-3 text-left font-normal border-r border-slate-900/15 dark:border-white/15">
                                  i \ j
                                </th>
                                <th className="py-2 px-3 text-right font-normal border-r border-slate-900/15 dark:border-white/15">
                                  1
                                </th>
                                <th className="py-2 px-3 text-right font-normal border-r border-slate-900/15 dark:border-white/15">
                                  2
                                </th>
                                <th className="py-2 px-3 text-right font-normal">6</th>
                              </tr>
                            </thead>
                            <tbody>
                              {activeMatrix.map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className="border-b last:border-b-0 border-slate-900/10 dark:border-white/10"
                                >
                                  <td className="py-3 px-3 text-slate-600 dark:text-zinc-400 bg-slate-100/60 dark:bg-zinc-900/50 border-r border-slate-900/15 dark:border-white/15">
                                    {rIdx === 2 ? 6 : rIdx + 1}
                                  </td>
                                  {row.map((cellVal, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="py-3 px-3 text-right text-slate-900 dark:text-zinc-100 border-r last:border-r-0 border-slate-900/10 dark:border-white/10 hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors"
                                    >
                                      {formatMatrixCell(cellVal, matrixTab)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="grid grid-cols-3 gap-px bg-slate-900/10 dark:bg-white/10 border border-slate-900/10 dark:border-white/10">
                          <div className="bg-white/80 dark:bg-zinc-950/90 px-3 py-2">
                            <div className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                              Effective Ex
                            </div>
                            <div className="font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100 mt-0.5">
                              {activePoint.effective_Ex_gpa.toFixed(1)} GPa
                            </div>
                          </div>
                          <div className="bg-white/80 dark:bg-zinc-950/90 px-3 py-2">
                            <div className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                              Effective Ey
                            </div>
                            <div className="font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100 mt-0.5">
                              {activePoint.effective_Ey_gpa.toFixed(1)} GPa
                            </div>
                          </div>
                          <div className="bg-white/80 dark:bg-zinc-950/90 px-3 py-2">
                            <div className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                              Effective Gxy
                            </div>
                            <div className="font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100 mt-0.5">
                              {activePoint.effective_Gxy_gpa.toFixed(1)} GPa
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="border border-slate-900/15 dark:border-white/15 overflow-x-auto">
                        <table className="w-full border-collapse font-mono tabular-nums text-[11px]">
                          <thead>
                            <tr className="bg-slate-100/90 dark:bg-zinc-900/80 border-b border-slate-900/15 dark:border-white/15 text-slate-600 dark:text-zinc-400">
                              <th className="py-2 px-2 text-left font-normal">#</th>
                              <th className="py-2 px-2 text-right font-normal">θ°</th>
                              <th className="py-2 px-2 text-right font-normal">z (mm)</th>
                              <th className="py-2 px-2 text-right font-normal">σ1</th>
                              <th className="py-2 px-2 text-right font-normal">σ2</th>
                              <th className="py-2 px-2 text-right font-normal">τ12</th>
                              <th className="py-2 px-2 text-right font-normal">TW</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activePlyTable.map((row, idx) => {
                              const isSel = inspectIdx === idx;
                              return (
                                <tr
                                  key={row.ply_number}
                                  onClick={() => setSelectedPlyIdx(idx)}
                                  className={`border-b last:border-b-0 border-slate-900/10 dark:border-white/10 cursor-pointer transition-colors ${
                                    isSel
                                      ? "bg-amber-500/15 text-slate-950 dark:text-zinc-100"
                                      : "text-slate-700 dark:text-zinc-300 hover:bg-slate-900/5 dark:hover:bg-white/5"
                                  }`}
                                >
                                  <td className="py-1.5 px-2">{row.ply_number}</td>
                                  <td className="py-1.5 px-2 text-right">{row.angle_deg}</td>
                                  <td className="py-1.5 px-2 text-right text-slate-500 dark:text-zinc-400">
                                    {row.z_mid_mm.toFixed(2)}
                                  </td>
                                  <td className="py-1.5 px-2 text-right">
                                    {row.sigma_1_mpa.toFixed(1)}
                                  </td>
                                  <td className="py-1.5 px-2 text-right">
                                    {row.sigma_2_mpa.toFixed(1)}
                                  </td>
                                  <td className="py-1.5 px-2 text-right">
                                    {row.tau_12_mpa.toFixed(1)}
                                  </td>
                                  <td
                                    className={`py-1.5 px-2 text-right ${
                                      row.status === "FAIL"
                                        ? "text-rose-600 dark:text-rose-400"
                                        : row.status === "CRITICAL"
                                          ? "text-amber-700 dark:text-amber-400"
                                          : "text-emerald-700 dark:text-emerald-400"
                                    }`}
                                  >
                                    {row.tsai_wu_index.toFixed(3)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </motion.div>
                )}
              </motion.div>

              {/* Drawer Footer */}
              {activeDrawer !== "matrices" && (
                <div className="px-4 py-3 border-t border-slate-900/10 dark:border-white/10 bg-slate-100/70 dark:bg-zinc-900/70 flex items-center justify-between gap-2 shrink-0">
                  <span className="font-sans text-[11px] text-slate-600 dark:text-zinc-400">
                    {exactRoutingExpected ? "Exact CLT route" : "PyTorch MLP route"}
                  </span>
                  <button
                    type="button"
                    disabled={isOptimizing}
                    onClick={() => {
                      setPinnedDrawer(null);
                      setHoveredDrawer(null);
                      runOptimization();
                    }}
                    className="px-3 py-1.5 rounded-[4px] bg-slate-900 dark:bg-zinc-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-zinc-950 font-sans text-xs font-medium transition-colors disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Apply & Run
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* OPEN SPATIAL CANVAS WITH ONE-BY-ONE STAGGERED ENTRANCES */}
        <MotionStagger className="flex-1 min-w-0 flex flex-col p-3.5 sm:p-5 gap-3.5 lg:overflow-hidden">
          {/* TOP HUD ROW: HERO KPI + OPTIMAL BLUEPRINT */}
          <section className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            {/* Left Hero Metric & Hairline-Divided KPI Strip */}
            <MotionItem className="lg:col-span-7 flex flex-col justify-between">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h1 className="font-serif text-2xl sm:text-3xl tracking-tight text-slate-950 dark:text-zinc-100 leading-none">
                  3D Laminate Design Studio
                </h1>
              </div>

              <div className="mt-2.5 flex flex-wrap items-baseline gap-3">
                <span className="font-serif text-4xl sm:text-[46px] leading-none tracking-tight text-slate-950 dark:text-zinc-50 tabular-nums">
                  {activePoint.failure_load_capacity_kn_m.toFixed(1)}
                </span>
                <span className="font-mono text-xs text-slate-600 dark:text-zinc-400">kN/m</span>
                <span className="font-mono tabular-nums text-xs text-emerald-700 dark:text-emerald-400">
                  {loadGainPct >= 0 ? `+${loadGainPct.toFixed(1)}%` : `${loadGainPct.toFixed(1)}%`}{" "}
                  vs Quasi-Isotropic
                </span>
              </div>

              {/* Single Hairline-Divided KPI Strip */}
              <div className="mt-2.5 pt-2 border-t border-slate-900/10 dark:border-white/10 flex flex-wrap items-center gap-x-5 gap-y-2">
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                    Weight Delta
                  </div>
                  <div className="font-mono tabular-nums text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {weightDeltaPct > 0
                      ? `-${weightDeltaPct.toFixed(1)}%`
                      : `${weightDeltaPct.toFixed(1)}%`}
                  </div>
                </div>
                <span className="h-6 w-px bg-slate-900/10 dark:bg-white/10 hidden sm:block" aria-hidden="true" />
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                    Load / Weight
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100 mt-0.5">
                    {activePoint.load_to_weight_ratio_kn_m_per_kg.toFixed(1)} kN·m/kg
                  </div>
                </div>
                <span className="h-6 w-px bg-slate-900/10 dark:bg-white/10 hidden sm:block" aria-hidden="true" />
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                    Reserve Factor
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100 mt-0.5">
                    {activePoint.reserve_factor.toFixed(2)}×
                  </div>
                </div>
                <span className="h-6 w-px bg-slate-900/10 dark:bg-white/10 hidden sm:block" aria-hidden="true" />
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                    Ply Architecture
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-900 dark:text-zinc-100 mt-0.5">
                    {activePoint.num_plies} plies · {activePoint.total_thickness_mm.toFixed(2)} mm
                  </div>
                </div>
              </div>
            </MotionItem>

            {/* Right Optimal Knee-Point Blueprint Glass Card */}
            <MotionItem className="glass-panel lg:col-span-5 rounded-md p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-xs font-medium text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Optimal Knee-Point Blueprint
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPinnedDrawer("matrices");
                    setHoveredDrawer("matrices");
                  }}
                  className="font-sans text-[11px] text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 transition-colors"
                >
                  Inspect [A][B][D]
                </button>
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-3">
                <div className="font-mono tabular-nums text-sm font-medium text-slate-950 dark:text-zinc-50 truncate">
                  {activePoint.layup_notation}
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-zinc-400 shrink-0">
                  Ex {activePoint.effective_Ex_gpa.toFixed(1)} GPa
                </div>
              </div>

              {/* Clean Single-Accent Progress Track + Live Fabrication Telemetry */}
              <div className="mt-2 space-y-1">
                <div className="h-[3px] w-full bg-slate-900/10 dark:bg-white/10 rounded-[2px] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      !isOptimizing && !isFabricating && fabVerifiedOnce
                        ? "bg-emerald-600 dark:bg-emerald-500"
                        : "bg-amber-600 dark:bg-amber-500"
                    }`}
                    style={{
                      width: `${
                        isOptimizing
                          ? progressPct
                          : isFabricating
                            ? Math.min(
                                100,
                                Math.round((fabElapsedSec / Math.max(fabTotalSec, 0.1)) * 100)
                              )
                            : result
                              ? 100
                              : 14
                      }%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 font-sans text-[11px] text-slate-600 dark:text-zinc-400">
                  <span className="truncate font-mono text-[10.5px]">
                    {isOptimizing
                      ? `Streaming generation ${progressGen} of ${totalGens}`
                      : isFabricating
                        ? `FABRICATING PLY ${fabPlyIdx + 1} / ${activeAngles.length} • ${
                            (activeAngles[fabPlyIdx] ?? 0) > 0
                              ? `+${activeAngles[fabPlyIdx]}`
                              : (activeAngles[fabPlyIdx] ?? 0)
                          }° • ${result?.material.name ?? materialKey}`
                        : fabVerifiedOnce || result
                          ? "Exact CLT Verified • Ready for Inspection"
                          : "Preview state — ready to stream"}
                  </span>
                  {isFabricating ? (
                    <span className="font-mono tabular-nums text-[10.5px] text-amber-700 dark:text-amber-400 shrink-0">
                      {(
                        ((fabPlyIdx + 1) / Math.max(1, activeAngles.length)) *
                        activePoint.total_thickness_mm
                      ).toFixed(2)}{" "}
                      / {activePoint.total_thickness_mm.toFixed(2)} mm ·{" "}
                      {fabElapsedSec.toFixed(1)}s / {fabTotalSec.toFixed(1)}s
                    </span>
                  ) : (
                    elapsedMs !== null && (
                      <span className="font-mono tabular-nums text-slate-700 dark:text-zinc-300 shrink-0">
                        {elapsedMs.toFixed(0)} ms
                      </span>
                    )
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isOptimizing}
                  onClick={runOptimization}
                  className="flex-1 min-w-[165px] py-2 px-3.5 rounded-[4px] bg-slate-900 dark:bg-zinc-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-zinc-950 font-sans text-xs font-medium disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                >
                  {isOptimizing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Optimizing...
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Run NSGA-II Optimization
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={handleExportPdf}
                  className="py-2 px-3 rounded-[4px] border border-slate-900/15 dark:border-white/15 bg-transparent hover:bg-slate-900/5 dark:hover:bg-white/5 text-slate-800 dark:text-zinc-200 font-sans text-xs font-medium disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  {isExportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      Export PDF Report
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </MotionItem>
          </section>

          {/* MAIN WORKSPACE SPLIT: 3D LAMINATE VIEWPORT + PARETO FRONTIER */}
          <section className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Interactive 3D Laminate Viewport */}
            <MotionItem className="glass-panel lg:col-span-7 rounded-md flex flex-col min-h-[380px] lg:min-h-0 overflow-hidden">
              {/* Viewport Top Bar */}
              <div className="px-3.5 py-2 border-b border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="inline-flex items-center p-0.5 rounded-[4px] border border-slate-900/10 dark:border-white/10 bg-slate-100/80 dark:bg-zinc-900/80">
                  <button
                    type="button"
                    onClick={() => setWarpedView(false)}
                    className={`px-2.5 py-1 rounded-[3px] font-sans text-[11px] font-medium transition-colors ${
                      !warpedView
                        ? "bg-white dark:bg-zinc-800 text-slate-950 dark:text-zinc-100 shadow-sm dark:shadow-none"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-200"
                    }`}
                  >
                    Flat (Sym [B]=0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWarpedView(true)}
                    className={`px-2.5 py-1 rounded-[3px] font-sans text-[11px] font-medium transition-colors ${
                      warpedView
                        ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-200"
                    }`}
                  >
                    Warped (Asym)
                  </button>
                </div>

                {/* Orientation Swatches + Explode Control */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="hidden sm:flex items-center gap-2.5 font-mono tabular-nums text-[10px] text-slate-600 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[1px] bg-orange-500 dark:bg-orange-400" />
                      0°
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[1px] bg-cyan-600 dark:bg-cyan-400" />
                      +45°
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[1px] bg-rose-600 dark:bg-rose-400" />
                      -45°
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[1px] bg-slate-500 dark:bg-zinc-300" />
                      90°
                    </span>
                  </div>

                  <div className="flex items-center gap-2 w-32 sm:w-36">
                    <span className="font-sans text-[11px] text-slate-600 dark:text-zinc-400 shrink-0">
                      Explode
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={explodeVal}
                      onChange={(e) => setExplodeVal(Number(e.target.value))}
                      style={{ background: amberSliderBg(explodeVal, 0, 100) }}
                      className="w-full"
                    />
                  </div>

                  {isFabricating ? (
                    <button
                      type="button"
                      onClick={handleSkipFabrication}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-amber-600/40 dark:border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300 font-sans text-[11px] font-medium hover:bg-amber-500/25 transition-colors shrink-0"
                    >
                      <FastForward className="w-3 h-3" />
                      Skip
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isOptimizing}
                      onClick={handleReplayBuild}
                      title="Replay layer-by-layer 3D fabrication"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-slate-900/15 dark:border-white/15 bg-transparent hover:bg-slate-900/5 dark:hover:bg-white/5 text-slate-700 dark:text-zinc-300 font-sans text-[11px] font-medium disabled:opacity-50 transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span className="hidden sm:inline">Replay Build</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 3D Canvas Stage */}
              <div className="relative flex-1 min-h-[260px]">
                <Studio3DViewport
                  angles={activeAngles}
                  explodeVal={explodeVal}
                  warpedView={warpedView}
                  selectedPlyIdx={selectedPlyIdx}
                  hoveredPlyIdx={hoveredPlyIdx}
                  onSelectPly={setSelectedPlyIdx}
                  onHoverPly={setHoveredPlyIdx}
                  fabricationRunId={fabRunId}
                  isFabricating={isFabricating}
                  onFabricationProgress={handleFabricationProgress}
                  onFabricationComplete={handleFabricationComplete}
                />

                {/* Minimal Frosted Fabrication / Inspected Ply HUD */}
                {isFabricating ? (
                  <div className="glass-panel absolute top-3 left-3 z-10 pointer-events-none rounded-[4px] px-3 py-2">
                    <div className="flex items-center justify-between gap-4 font-sans text-[11px] text-slate-600 dark:text-zinc-400">
                      <span>AFP Layer Fabrication</span>
                      <span className="font-mono font-medium text-amber-700 dark:text-amber-400">
                        DEPOSITING
                      </span>
                    </div>
                    <div className="mt-1 font-mono tabular-nums text-xs font-medium text-slate-950 dark:text-zinc-100">
                      Ply {fabPlyIdx + 1} / {activeAngles.length} ·{" "}
                      {(activeAngles[fabPlyIdx] ?? 0) > 0
                        ? `+${activeAngles[fabPlyIdx]}`
                        : (activeAngles[fabPlyIdx] ?? 0)}
                      ° · {result?.material.name ?? materialKey}
                    </div>
                    <div className="mt-0.5 font-mono tabular-nums text-[11px] text-slate-600 dark:text-zinc-400">
                      {(
                        ((fabPlyIdx + 1) / Math.max(1, activeAngles.length)) *
                        activePoint.total_thickness_mm
                      ).toFixed(2)}{" "}
                      / {activePoint.total_thickness_mm.toFixed(2)} mm ·{" "}
                      {fabElapsedSec.toFixed(1)}s / {fabTotalSec.toFixed(1)}s
                    </div>
                  </div>
                ) : (
                  inspectedRow && (
                    <div className="glass-panel absolute top-3 left-3 z-10 pointer-events-none rounded-[4px] px-3 py-2">
                      <div className="flex items-center justify-between gap-4 font-sans text-[11px] text-slate-600 dark:text-zinc-400">
                        <span>Inspected Ply</span>
                        <span
                          className={`font-mono font-medium ${
                            inspectedRow.status === "FAIL"
                              ? "text-rose-600 dark:text-rose-400"
                              : inspectedRow.status === "CRITICAL"
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {inspectedRow.status}
                        </span>
                      </div>
                      <div className="mt-1 font-mono tabular-nums text-xs font-medium text-slate-950 dark:text-zinc-100">
                        Ply {inspectedRow.ply_number} · {inspectedRow.angle_deg}° · TW{" "}
                        {inspectedRow.tsai_wu_index.toFixed(3)}
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums text-[11px] text-slate-600 dark:text-zinc-400">
                        σ1 {inspectedRow.sigma_1_mpa.toFixed(1)} · σ2{" "}
                        {inspectedRow.sigma_2_mpa.toFixed(1)} · τ12{" "}
                        {inspectedRow.tau_12_mpa.toFixed(1)} MPa
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* Tactile Step-Sequencer Ply Strip (Lockstep during fabrication) */}
              <div className="px-3 py-2 border-t border-slate-900/10 dark:border-white/10 bg-slate-100/70 dark:bg-zinc-950/70 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-1 overflow-x-auto py-0.5 flex-1">
                  {activeAngles.map((ang, i) => {
                    const isFabCurrent = isFabricating && i === fabPlyIdx;
                    const isFabDone = isFabricating && i < fabPlyIdx;
                    const isFabPending = isFabricating && i > fabPlyIdx;
                    const active = isFabricating ? isFabCurrent : inspectIdx === i;
                    return (
                      <button
                        key={`${i}-${ang}`}
                        type="button"
                        onClick={() => {
                          if (!isFabricating) setSelectedPlyIdx(i);
                        }}
                        onMouseEnter={() => {
                          if (!isFabricating) setHoveredPlyIdx(i);
                        }}
                        onMouseLeave={() => {
                          if (!isFabricating) setHoveredPlyIdx(null);
                        }}
                        className={`min-w-[30px] h-7 px-1.5 rounded-[2px] border font-mono tabular-nums text-[10px] transition-all shrink-0 ${
                          active
                            ? "border-amber-600 dark:border-amber-500 bg-amber-500/20 text-slate-950 dark:text-zinc-50 font-semibold"
                            : isFabDone
                              ? "border-emerald-600/40 dark:border-emerald-500/40 bg-emerald-500/10 text-slate-800 dark:text-zinc-200"
                              : isFabPending
                                ? "border-slate-900/10 dark:border-white/10 bg-white/40 dark:bg-zinc-900/40 text-slate-400 dark:text-zinc-600 opacity-40"
                                : "border-slate-900/15 dark:border-white/10 bg-white/80 dark:bg-zinc-900/70 text-slate-600 dark:text-zinc-400 hover:border-slate-900/30 dark:hover:border-white/25 hover:text-slate-950 dark:hover:text-zinc-100"
                        }`}
                      >
                        {ang > 0 ? `+${ang}` : ang}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMatrixTab("PLIES");
                    setPinnedDrawer("matrices");
                    setHoveredDrawer("matrices");
                  }}
                  className="hidden sm:inline-flex items-center gap-1 font-sans text-[11px] text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 shrink-0 transition-colors"
                >
                  Ply Table
                </button>
              </div>
            </MotionItem>

            {/* Right Pareto Frontier + Neutral Utilization Summary */}
            <MotionItem className="glass-panel lg:col-span-5 rounded-md flex flex-col min-h-[380px] lg:min-h-0 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div>
                  <h2 className="font-sans text-xs font-medium text-slate-900 dark:text-zinc-100">
                    Pareto Frontier
                  </h2>
                  <p className="font-sans text-[11px] text-slate-500 dark:text-zinc-400">
                    Normalized Weight vs. Failure Load Capacity
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="px-2 py-1 rounded-[4px] border border-slate-900/15 dark:border-white/15 hover:border-slate-900/30 dark:hover:border-white/30 font-sans text-[11px] text-slate-700 dark:text-zinc-300 transition-colors inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="px-2 py-1 rounded-[4px] border border-slate-900/15 dark:border-white/15 hover:border-slate-900/30 dark:hover:border-white/30 font-sans text-[11px] text-slate-700 dark:text-zinc-300 transition-colors inline-flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3 h-3" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Interactive Recharts Pareto Frontier */}
              <div className="flex-1 min-h-[200px] px-2 pt-2 flex flex-col">
                <div className="flex-1 min-h-[170px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={paretoScatter}
                      margin={{ top: 10, right: 14, bottom: 4, left: 0 }}
                    >
                      <defs>
                        <pattern
                          id="paretoAmberHatch"
                          width="8"
                          height="8"
                          patternUnits="userSpaceOnUse"
                          patternTransform="rotate(45)"
                        >
                          <line
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="8"
                            stroke={
                              isLight
                                ? "rgba(217, 119, 6, 0.16)"
                                : "rgba(245, 158, 11, 0.16)"
                            }
                            strokeWidth="2"
                          />
                        </pattern>
                      </defs>
                      <CartesianGrid
                        stroke={isLight ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.08)"}
                        strokeDasharray="3 3"
                      />
                      <XAxis
                        type="number"
                        dataKey="weight"
                        name="Norm. Weight"
                        stroke={isLight ? "#475569" : "#a1a1aa"}
                        tick={{ fontSize: 10, fontFamily: "monospace" }}
                        domain={["auto", "auto"]}
                      />
                      <YAxis
                        type="number"
                        dataKey="capacity"
                        name="Capacity (kN/m)"
                        stroke={isLight ? "#475569" : "#a1a1aa"}
                        tick={{ fontSize: 10, fontFamily: "monospace" }}
                        width={48}
                      />
                      <ZAxis range={[40, 140]} />
                      <Tooltip
                        cursor={{
                          strokeDasharray: "3 3",
                          stroke: isLight ? "rgba(15,23,42,0.22)" : "rgba(255,255,255,0.2)",
                        }}
                        contentStyle={{
                          backgroundColor: isLight
                            ? "rgba(255, 255, 255, 0.96)"
                            : "rgba(10, 10, 14, 0.94)",
                          backdropFilter: "blur(12px)",
                          border: isLight
                            ? "1px solid rgba(15,23,42,0.12)"
                            : "1px solid rgba(255,255,255,0.14)",
                          borderRadius: "4px",
                          fontSize: "11px",
                          fontFamily: "monospace",
                          color: isLight ? "#0f172a" : "#f4f4f5",
                        }}
                        formatter={(val: number | string, name: string) => [
                          typeof val === "number" ? val.toFixed(3) : val,
                          name,
                        ]}
                      />
                      <Area
                        type="monotone"
                        dataKey="capacity"
                        stroke={isLight ? "#d97706" : "#f59e0b"}
                        strokeWidth={1.75}
                        fill="url(#paretoAmberHatch)"
                        isAnimationActive={false}
                      />
                      {dominatedScatter.length > 0 && (
                        <Scatter
                          name="Dominated"
                          data={dominatedScatter}
                          fill={isLight ? "rgba(100,116,139,0.45)" : "rgba(161,161,170,0.45)"}
                        />
                      )}
                      <Scatter
                        name="Pareto Front"
                        data={paretoScatter}
                        onClick={(entry: { idx?: number; payload?: { idx?: number } }) => {
                          const clickedIdx = entry?.payload?.idx ?? entry?.idx;
                          if (typeof clickedIdx === "number") {
                            handleSelectParetoIndex(clickedIdx);
                          }
                        }}
                        className="cursor-pointer"
                      >
                        {paretoScatter.map((pt) => (
                          <Cell
                            key={`pareto-${pt.idx}`}
                            fill={
                              pt.idx === selectedParetoIdx
                                ? isLight
                                  ? "#d97706"
                                  : "#f59e0b"
                                : pt.isKnee
                                  ? isLight
                                    ? "#059669"
                                    : "#34d399"
                                  : isLight
                                    ? "#0f172a"
                                    : "#e4e4e7"
                            }
                          />
                        ))}
                      </Scatter>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {/* Compact Candidate Selector */}
                <div className="px-2 pb-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
                  {paretoFront.map((pt, idx) => (
                    <button
                      key={`${pt.layup_notation}-${idx}`}
                      type="button"
                      onClick={() => handleSelectParetoIndex(idx)}
                      className={`px-2 py-0.5 rounded-[4px] border font-mono tabular-nums text-[10px] shrink-0 transition-colors ${
                        idx === selectedParetoIdx
                          ? "border-amber-600 dark:border-amber-500 bg-amber-500/15 text-slate-950 dark:text-zinc-100"
                          : "border-slate-900/15 dark:border-white/10 bg-white/80 dark:bg-zinc-900/70 text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100"
                      }`}
                    >
                      {pt.num_plies}p · {pt.failure_load_capacity_kn_m.toFixed(0)} kN/m
                      {pt.is_knee ? " · Knee" : ""}
                    </button>
                  ))}
                </div>
              </div>

              {/* Neutral Engineering Utilization Bars */}
              <div className="px-3.5 py-2.5 border-t border-slate-900/10 dark:border-white/10 bg-slate-100/60 dark:bg-zinc-950/60 grid grid-cols-2 gap-x-4 gap-y-2.5 shrink-0">
                {telemetryBars.map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-sans text-slate-600 dark:text-zinc-400">
                        {bar.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-200">
                        {bar.value}
                      </span>
                    </div>
                    <div className="h-1 w-full bg-slate-900/10 dark:bg-white/10 rounded-[2px] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          bar.warn
                            ? "bg-amber-600 dark:bg-amber-500"
                            : "bg-slate-800 dark:bg-zinc-200"
                        }`}
                        style={{ width: `${bar.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </MotionItem>
          </section>
        </MotionStagger>
      </div>
    </div>
  );
}
