"use client";

import { useEffect, useRef, useState } from "react";

export function FeatureBentoGrid() {
  const [beamMode, setBeamMode] = useState<"sym" | "asym">("sym");
  const [bentoMat, setBentoMat] = useState<"carbon" | "glass">("carbon");
  const beamContainerRef = useRef<HTMLDivElement>(null);
  const beamCanvasRef = useRef<HTMLCanvasElement>(null);
  const beamModeRef = useRef<"sym" | "asym">("sym");
  const visibleRef = useRef(true);

  useEffect(() => {
    beamModeRef.current = beamMode;
  }, [beamMode]);

  useEffect(() => {
    const container = beamContainerRef.current;
    const canvas = beamCanvasRef.current;
    if (!container || !canvas) return;

    let rafId = 0;

    const renderBeam = () => {
      const w = Math.max(10, container.clientWidth);
      const h = Math.max(10, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(w * dpr);
      const targetH = Math.floor(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const t = performance.now() * 0.001;
        ctx.clearRect(0, 0, w, h);

        const cols = [
          "#06b6d4",
          "#f97316",
          "#fb7185",
          "#10b981",
          "#10b981",
          "#fb7185",
          "#f97316",
          "#06b6d4",
        ];
        const warpAmt = beamModeRef.current === "asym" ? 26 + Math.sin(t * 2.5) * 6 : 0;

        cols.forEach((col, i) => {
          ctx.strokeStyle = col;
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          for (let s = 0; s <= 40; s++) {
            const u = s / 40;
            const x = w * 0.12 + u * (w * 0.76);
            const arch = -Math.sin(u * Math.PI) * warpAmt;
            const y = h * 0.46 + (i - 3.5) * 7 + arch;
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        });
      }
    };

    const loop = () => {
      if (visibleRef.current) {
        renderBeam();
        rafId = window.requestAnimationFrame(loop);
      } else {
        rafId = 0;
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = entry.isIntersecting;
        if (entry.isIntersecting && !rafId) {
          rafId = window.requestAnimationFrame(loop);
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(container);

    rafId = window.requestAnimationFrame(loop);
    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const matSpecs =
    bentoMat === "carbon"
      ? { e1: "181", e2: "10.3", g12: "7.17", nu12: "0.28" }
      : { e1: "38.6", e2: "8.27", g12: "4.14", nu12: "0.26" };

  return (
    <section
      id="features"
      className="py-24 sm:py-32 bg-transparent border-t border-black/[0.08] dark:border-white/[0.06]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="font-serif text-4xl sm:text-6xl text-zinc-950 dark:text-zinc-50 tracking-tight">
            Everything you need to simulate, optimize, and verify.
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Tall Card: Symmetric & Balanced Stacking */}
          <div className="glass-panel lg:col-span-6 rounded-md p-7 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xl font-semibold text-zinc-950 dark:text-zinc-100">
                  Symmetric &amp; Balanced Stacking
                </h3>
                <span
                  className={`font-mono text-[10px] px-2.5 py-1 rounded-full border ${
                    beamMode === "sym"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-600/30 dark:border-emerald-500/30"
                      : "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-600/30 dark:border-rose-500/30"
                  }`}
                >
                  {beamMode === "sym" ? "[B] = 0 • FLAT" : "[B] ≠ 0 • WARPED"}
                </span>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
                Enforcing mid-plane symmetry eliminates stretching-bending coupling (
                <span className="font-mono text-zinc-900 dark:text-zinc-200">[B] = 0</span>),
                preventing residual thermal warping and twisting under axial loads.
              </p>

              {/* Interactive Mini-Toggle */}
              <div className="inline-flex p-1 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-black/[0.09] dark:border-white/10 mb-6">
                <button
                  type="button"
                  onClick={() => setBeamMode("sym")}
                  className={`px-3.5 py-1.5 rounded-[4px] font-mono text-[11px] transition-all ${
                    beamMode === "sym"
                      ? "bg-white dark:bg-zinc-100 text-zinc-950 font-semibold shadow-sm dark:shadow-none"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  Symmetric ([B] = 0 &bull; Flat)
                </button>
                <button
                  type="button"
                  onClick={() => setBeamMode("asym")}
                  className={`px-3.5 py-1.5 rounded-[4px] font-mono text-[11px] transition-all ${
                    beamMode === "asym"
                      ? "bg-rose-600 dark:bg-rose-500 text-white dark:text-zinc-950 font-semibold"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  Asymmetric ([B] &ne; 0 &bull; Warped)
                </button>
              </div>
            </div>

            {/* Live Animated Beam Cross-Section Canvas */}
            <div
              ref={beamContainerRef}
              className="relative rounded-md bg-zinc-950 border border-black/15 dark:border-white/10 h-64 w-full overflow-hidden"
            >
              <canvas ref={beamCanvasRef} className="absolute inset-0 w-full h-full block" />
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between font-mono text-[10px] text-zinc-400 bg-zinc-900/85 backdrop-blur px-3 py-1.5 rounded border border-white/5 tabular-nums">
                <span>
                  {beamMode === "sym" ? "CURVATURE κx: 0.0000 mm⁻¹" : "CURVATURE κx: 0.0148 mm⁻¹"}
                </span>
                <span className={beamMode === "sym" ? "text-emerald-400" : "text-rose-400"}>
                  {beamMode === "sym" ? "WARP-FREE LAMINATE" : "RESIDUAL TWIST DETECTED"}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: 2 Stacked Cards */}
          <div className="lg:col-span-6 flex flex-col gap-6">
            {/* Top-Right Card: Aerospace Material Library */}
            <div className="glass-panel rounded-md p-7 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h3 className="text-xl font-semibold text-zinc-950 dark:text-zinc-100">
                  Aerospace Material Library
                </h3>
                <div className="inline-flex p-1 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-black/[0.09] dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setBentoMat("carbon")}
                    className={`px-3 py-1 rounded-[4px] font-mono text-[10px] uppercase transition-all ${
                      bentoMat === "carbon"
                        ? "bg-amber-500/20 text-amber-800 dark:text-orange-300 border border-amber-600/40 dark:border-orange-500/40"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200"
                    }`}
                  >
                    T300/5208 Carbon
                  </button>
                  <button
                    type="button"
                    onClick={() => setBentoMat("glass")}
                    className={`px-3 py-1 rounded-[4px] font-mono text-[10px] uppercase transition-all ${
                      bentoMat === "glass"
                        ? "bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border border-cyan-600/40 dark:border-cyan-500/40"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200"
                    }`}
                  >
                    E-Glass/Epoxy
                  </button>
                </div>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-6">
                Calibrated orthotropic engineering constants for aerospace-grade carbon/epoxy and
                structural glass/epoxy prepregs.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                <div className="p-3 rounded-[4px] bg-zinc-50 dark:bg-zinc-950 border border-black/[0.08] dark:border-white/5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">E1 (Long.)</div>
                  <div className="text-lg font-semibold text-cyan-700 dark:text-cyan-400 mt-1">
                    {matSpecs.e1} <span className="text-[10px] text-zinc-500 dark:text-zinc-400">GPa</span>
                  </div>
                </div>
                <div className="p-3 rounded-[4px] bg-zinc-50 dark:bg-zinc-950 border border-black/[0.08] dark:border-white/5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">E2 (Trans.)</div>
                  <div className="text-lg font-semibold text-amber-700 dark:text-orange-400 mt-1">
                    {matSpecs.e2} <span className="text-[10px] text-zinc-500 dark:text-zinc-400">GPa</span>
                  </div>
                </div>
                <div className="p-3 rounded-[4px] bg-zinc-50 dark:bg-zinc-950 border border-black/[0.08] dark:border-white/5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">G12 (Shear)</div>
                  <div className="text-lg font-semibold text-rose-700 dark:text-rose-400 mt-1">
                    {matSpecs.g12} <span className="text-[10px] text-zinc-500 dark:text-zinc-400">GPa</span>
                  </div>
                </div>
                <div className="p-3 rounded-[4px] bg-zinc-50 dark:bg-zinc-950 border border-black/[0.08] dark:border-white/5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">&nu;12 (Poisson)</div>
                  <div className="text-lg font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                    {matSpecs.nu12}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom-Right Card: Multi-Axial & Bending Verification */}
            <div className="glass-panel rounded-md p-7 sm:p-8 flex-1 flex flex-col justify-between">
              <div>
                <h3 className="text-xl font-semibold text-zinc-950 dark:text-zinc-100 mb-2">
                  Multi-Axial &amp; Bending Verification
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-6">
                  Simultaneous in-plane (
                  <span className="font-mono text-zinc-900 dark:text-zinc-200">Nx, Ny, Nxy</span>)
                  and bending (
                  <span className="font-mono text-zinc-900 dark:text-zinc-200">Mx, My, Mxy</span>)
                  stress transformations across every ply.
                </p>
              </div>
              <div className="rounded-md bg-zinc-50 dark:bg-zinc-950 border border-black/[0.08] dark:border-white/10 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono text-[11px]">
                <div className="px-3 py-2.5 rounded-[4px] bg-white dark:bg-zinc-900 border border-black/[0.08] dark:border-white/10 text-center w-full sm:w-auto">
                  <div className="text-[9px] text-zinc-500 dark:text-zinc-400 uppercase">Load Vector</div>
                  <div className="text-cyan-700 dark:text-cyan-400 mt-0.5">Nx, Ny, Nxy</div>
                  <div className="text-amber-700 dark:text-orange-400 text-[10px]">Mx, My, Mxy</div>
                </div>
                <svg
                  width="24"
                  height="12"
                  viewBox="0 0 24 12"
                  fill="none"
                  className="hidden sm:block shrink-0"
                  aria-hidden="true"
                >
                  <path d="M0 6H22M22 6L17 1M22 6L17 11" stroke="#71717a" strokeWidth="1.2" />
                </svg>
                <div className="px-3 py-2.5 rounded-[4px] bg-white dark:bg-zinc-900 border border-black/[0.08] dark:border-white/10 text-center w-full sm:w-auto">
                  <div className="text-[9px] text-zinc-500 dark:text-zinc-400 uppercase">Ply Stress</div>
                  <div className="text-zinc-900 dark:text-zinc-200 mt-0.5">&sigma;1, &sigma;2, &tau;12</div>
                  <div className="text-zinc-500 dark:text-zinc-400 text-[10px]">Local Axes</div>
                </div>
                <svg
                  width="24"
                  height="12"
                  viewBox="0 0 24 12"
                  fill="none"
                  className="hidden sm:block shrink-0"
                  aria-hidden="true"
                >
                  <path d="M0 6H22M22 6L17 1M22 6L17 11" stroke="#71717a" strokeWidth="1.2" />
                </svg>
                <div className="px-3.5 py-2.5 rounded-[4px] bg-emerald-500/10 border border-emerald-600/35 dark:border-emerald-500/35 text-center w-full sm:w-auto">
                  <div className="text-[9px] text-emerald-700 dark:text-emerald-400 uppercase">Failure Gate</div>
                  <div className="text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">Tsai-Wu &lt; 1.0</div>
                  <div className="text-emerald-700/80 dark:text-emerald-400/80 text-[10px]">VERIFIED</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
