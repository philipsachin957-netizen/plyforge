"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowUpRight } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { API_BASE_URL, type BenchmarksPayload } from "@/lib/api";
import { useTheme } from "@/components/ThemeProvider";
import { MotionItem, MotionStagger } from "@/components/MotionPrimitives";

export default function BenchmarksPage() {
  const { theme } = useTheme();
  const isLight = theme === "light";

  const [data, setData] = useState<BenchmarksPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [parityTarget, setParityTarget] = useState<"capacity" | "tsai_wu">("capacity");

  const fetchBenchmarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/benchmarks`);
      if (!res.ok) {
        throw new Error(`Backend returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as BenchmarksPayload;
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Unable to reach ${API_BASE_URL}/api/benchmarks (${err.message}). Start uvicorn backend.api.main:app --port 8000.`
          : "Unable to load live benchmark metrics."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBenchmarks();
  }, [fetchBenchmarks]);

  const inferenceChartData = useMemo(() => {
    const inf = data?.inference_benchmark_per_1000;
    if (!inf) return [];
    return [
      { engine: "Exact CLT (Seq.)", ms: inf.exact_clt_sequential_ms },
      { engine: "Exact CLT (Vec.)", ms: inf.exact_clt_vectorized_ms },
      { engine: "PyTorch MLP", ms: inf.pytorch_mlp_cpu_ms },
    ];
  }, [data]);

  const parityData = useMemo(() => {
    if (!data?.parity_samples) return [];
    return data.parity_samples.map((s) => ({
      actual: parityTarget === "capacity" ? s.actual_capacity_kn_m : s.actual_tsai_wu,
      predicted: parityTarget === "capacity" ? s.predicted_capacity_kn_m : s.predicted_tsai_wu,
      material: s.material,
      plies: s.num_plies,
    }));
  }, [data, parityTarget]);

  const parityDomainMax = useMemo(() => {
    if (!parityData.length) return 1000;
    const vals = parityData.flatMap((d) => [d.actual, d.predicted]);
    return Math.ceil(Math.max(...vals) * 1.05);
  }, [parityData]);

  return (
    <div className="relative min-h-screen bg-transparent pt-24 pb-24">
      <MotionStagger className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <MotionItem>
          <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-slate-900/10 dark:border-white/10 pb-7">
            <div>
              <h1 className="font-serif text-4xl sm:text-6xl text-slate-950 dark:text-zinc-50 tracking-tight">
                Benchmark &amp; Validation Lab
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 mt-3 max-w-2xl leading-relaxed">
                Live validation telemetry from{" "}
                <span className="font-mono text-slate-900 dark:text-zinc-200">
                  GET /api/benchmarks
                </span>
                : PyTorch MLP surrogate parity against held-out CLT samples, 1,000-eval inference
                latency, and NSGA-II vs. Quasi-Isotropic case studies.
              </p>
            </div>
            <Link
              href="/studio"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-sans text-xs font-medium hover:bg-slate-800 dark:hover:bg-white transition-colors shrink-0"
            >
              Open 3D Studio
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </header>
        </MotionItem>

        {error && (
          <MotionItem>
            <div className="glass-panel rounded-[4px] border-rose-600/35 dark:border-rose-500/35 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 dark:text-zinc-300">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>{error}</span>
              </span>
              <button
                type="button"
                onClick={fetchBenchmarks}
                className="font-medium text-slate-950 dark:text-zinc-100 hover:text-amber-700 dark:hover:text-amber-400 underline underline-offset-4"
              >
                Retry
              </button>
            </div>
          </MotionItem>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="glass-panel h-28 rounded-md animate-pulse" />
            ))}
          </div>
        ) : (
          data && (
            <>
              {/* Measured Surrogate Metrics Strip */}
              <MotionStagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
                <MotionItem className="glass-panel p-5 rounded-md">
                  <div className="font-sans text-xs text-slate-600 dark:text-zinc-400">
                    Overall Validation R²
                  </div>
                  <div className="font-serif text-4xl text-emerald-700 dark:text-emerald-400 mt-1.5 leading-none">
                    {data.validation_metrics.overall_r2.toFixed(5)}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 mt-2">
                    {data.dataset.val_samples.toLocaleString()} held-out CLT samples
                  </div>
                </MotionItem>

                <MotionItem className="glass-panel p-5 rounded-md">
                  <div className="font-sans text-xs text-slate-600 dark:text-zinc-400">
                    Tsai-Wu Index R²
                  </div>
                  <div className="font-serif text-4xl text-slate-950 dark:text-zinc-100 mt-1.5 leading-none">
                    {data.validation_metrics.max_tsai_wu_r2.toFixed(5)}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 mt-2">
                    MAE: {data.validation_metrics.max_tsai_wu_mae.toFixed(5)}
                  </div>
                </MotionItem>

                <MotionItem className="glass-panel p-5 rounded-md">
                  <div className="font-sans text-xs text-slate-600 dark:text-zinc-400">
                    Failure Capacity R²
                  </div>
                  <div className="font-serif text-4xl text-amber-700 dark:text-amber-400 mt-1.5 leading-none">
                    {data.validation_metrics.failure_load_capacity_r2.toFixed(5)}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 mt-2">
                    MAE: {data.validation_metrics.failure_load_capacity_mae_kn_per_m.toFixed(2)} kN/m
                  </div>
                </MotionItem>

                <MotionItem className="glass-panel p-5 rounded-md">
                  <div className="font-sans text-xs text-slate-600 dark:text-zinc-400">
                    Inference Speedup
                  </div>
                  <div className="font-serif text-4xl text-slate-950 dark:text-zinc-100 mt-1.5 leading-none">
                    {data.inference_benchmark_per_1000.speedup_vs_exact_clt_sequential.toFixed(2)}×
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 mt-2">
                    {data.inference_benchmark_per_1000.pytorch_mlp_cpu_ms.toFixed(2)} ms / 1,000 evals
                  </div>
                </MotionItem>
              </MotionStagger>

              {/* Parity Scatter Plot + Speedup Bar Chart */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <MotionItem className="glass-panel lg:col-span-7 rounded-md p-5 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                    <div>
                      <h2 className="font-serif text-2xl sm:text-3xl text-slate-950 dark:text-zinc-50">
                        Surrogate vs. Exact CLT Parity ({data.parity_samples.length} Samples)
                      </h2>
                      <p className="font-sans text-xs text-slate-600 dark:text-zinc-400 mt-1">
                        Measured PyTorch MLP predictions vs. analytical CLT ground truth (y = x ideal)
                      </p>
                    </div>
                    <div className="inline-flex p-0.5 rounded-[4px] bg-slate-100/90 dark:bg-zinc-900/90 border border-slate-900/10 dark:border-white/10 font-sans text-xs">
                      <button
                        type="button"
                        onClick={() => setParityTarget("capacity")}
                        className={`px-3 py-1 rounded-[3px] font-medium transition-colors ${
                          parityTarget === "capacity"
                            ? "bg-white dark:bg-zinc-800 text-slate-950 dark:text-zinc-100 shadow-sm dark:shadow-none"
                            : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-200"
                        }`}
                      >
                        Capacity (kN/m)
                      </button>
                      <button
                        type="button"
                        onClick={() => setParityTarget("tsai_wu")}
                        className={`px-3 py-1 rounded-[3px] font-medium transition-colors ${
                          parityTarget === "tsai_wu"
                            ? "bg-white dark:bg-zinc-800 text-slate-950 dark:text-zinc-100 shadow-sm dark:shadow-none"
                            : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-200"
                        }`}
                      >
                        Tsai-Wu Index
                      </button>
                    </div>
                  </div>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 10, right: 20, bottom: 16, left: 4 }}>
                        <CartesianGrid
                          stroke={isLight ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.08)"}
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          type="number"
                          dataKey="actual"
                          name="Exact CLT"
                          stroke={isLight ? "#475569" : "#a1a1aa"}
                          tick={{ fontSize: 10, fontFamily: "monospace" }}
                          domain={[0, parityDomainMax]}
                        />
                        <YAxis
                          type="number"
                          dataKey="predicted"
                          name="PyTorch MLP"
                          stroke={isLight ? "#475569" : "#a1a1aa"}
                          tick={{ fontSize: 10, fontFamily: "monospace" }}
                          domain={[0, parityDomainMax]}
                        />
                        <ReferenceLine
                          segment={[
                            { x: 0, y: 0 },
                            { x: parityDomainMax, y: parityDomainMax },
                          ]}
                          stroke={isLight ? "#d97706" : "#f59e0b"}
                          strokeDasharray="4 4"
                        />
                        <Tooltip
                          cursor={{ strokeDasharray: "3 3" }}
                          contentStyle={{
                            backgroundColor: isLight
                              ? "rgba(255, 255, 255, 0.96)"
                              : "rgba(10, 10, 14, 0.94)",
                            border: isLight
                              ? "1px solid rgba(15,23,42,0.12)"
                              : "1px solid rgba(255,255,255,0.14)",
                            borderRadius: "4px",
                            fontFamily: "monospace",
                            fontSize: "11px",
                            color: isLight ? "#0f172a" : "#f4f4f5",
                          }}
                        />
                        <Scatter
                          name="Validation Samples"
                          data={parityData}
                          fill={isLight ? "#0f172a" : "#e4e4e7"}
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </MotionItem>

                <MotionItem className="glass-panel lg:col-span-5 rounded-md p-5 sm:p-7 flex flex-col justify-between">
                  <div>
                    <h2 className="font-serif text-2xl sm:text-3xl text-slate-950 dark:text-zinc-50">
                      Inference Latency (1,000 Evals)
                    </h2>
                    <p className="font-sans text-xs text-slate-600 dark:text-zinc-400 mt-1">
                      CPU time in milliseconds — lower is faster
                    </p>
                  </div>
                  <div className="h-64 w-full mt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={inferenceChartData}
                        layout="vertical"
                        margin={{ left: 16, right: 24 }}
                      >
                        <CartesianGrid
                          stroke={isLight ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.08)"}
                          strokeDasharray="3 3"
                          horizontal={false}
                        />
                        <XAxis
                          type="number"
                          stroke={isLight ? "#475569" : "#a1a1aa"}
                          tick={{ fontSize: 10, fontFamily: "monospace" }}
                          unit=" ms"
                        />
                        <YAxis
                          type="category"
                          dataKey="engine"
                          stroke={isLight ? "#334155" : "#d4d4d8"}
                          tick={{ fontSize: 10, fontFamily: "monospace" }}
                          width={115}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: isLight
                              ? "rgba(255, 255, 255, 0.96)"
                              : "rgba(10, 10, 14, 0.94)",
                            border: isLight
                              ? "1px solid rgba(15,23,42,0.12)"
                              : "1px solid rgba(255,255,255,0.14)",
                            borderRadius: "4px",
                            fontFamily: "monospace",
                            fontSize: "11px",
                            color: isLight ? "#0f172a" : "#f4f4f5",
                          }}
                        />
                        <Bar
                          dataKey="ms"
                          fill={isLight ? "#d97706" : "#f59e0b"}
                          radius={[0, 4, 4, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </MotionItem>
              </section>

              {/* Case-Study Comparison Table */}
              <MotionItem className="space-y-4">
                <h2 className="font-serif text-3xl sm:text-4xl text-slate-950 dark:text-zinc-50">
                  Measured Case Studies: AI NSGA-II vs. Quasi-Isotropic
                </h2>

                <div className="glass-panel rounded-md overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs tabular-nums">
                      <thead className="bg-slate-100/90 dark:bg-zinc-900/80 border-b border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-zinc-400 font-sans text-xs">
                        <tr>
                          <th className="px-5 py-3 font-medium">Scenario</th>
                          <th className="px-5 py-3 font-medium">Material</th>
                          <th className="px-5 py-3 font-medium">AI Optimal Layup</th>
                          <th className="px-5 py-3 font-medium">Quasi-Isotropic Baseline</th>
                          <th className="px-5 py-3 text-right font-medium">AI Capacity</th>
                          <th className="px-5 py-3 text-right font-medium">QI Capacity</th>
                          <th className="px-5 py-3 text-right font-medium">Weight / Load Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/10 dark:divide-white/10 text-slate-800 dark:text-zinc-200">
                        {data.case_studies.map((cs) => (
                          <tr
                            key={cs.id}
                            className="hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors"
                          >
                            <td className="px-5 py-3.5 font-sans font-medium text-slate-950 dark:text-zinc-100">
                              {cs.title}
                            </td>
                            <td className="px-5 py-3.5 text-slate-600 dark:text-zinc-400">
                              {cs.material}
                            </td>
                            <td className="px-5 py-3.5 text-amber-700 dark:text-amber-300">
                              {cs.ai_optimal.layup_notation} ({cs.ai_optimal.num_plies}p)
                            </td>
                            <td className="px-5 py-3.5 text-slate-600 dark:text-zinc-400">
                              {cs.quasi_isotropic.layup_notation} ({cs.quasi_isotropic.num_plies}p)
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              {cs.ai_optimal.failure_load_capacity_kn_m.toFixed(1)} kN/m
                            </td>
                            <td className="px-5 py-3.5 text-right text-slate-600 dark:text-zinc-400">
                              {cs.quasi_isotropic.failure_load_capacity_kn_m.toFixed(1)} kN/m
                            </td>
                            <td className="px-5 py-3.5 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                              {cs.deltas.weight_savings_pct > 0
                                ? `-${cs.deltas.weight_savings_pct}% wt`
                                : `+${cs.deltas.failure_load_gain_pct}% load`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </MotionItem>
            </>
          )
        )}
      </MotionStagger>
    </div>
  );
}
