"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";

interface StepItem {
  id: string;
  menuLabel: string;
  badge: string;
  title: string;
  desc: string;
  cta: string;
  href: string;
  metric: string;
  label: string;
}

const HOW_STEPS: StepItem[] = [
  {
    id: "clt",
    menuLabel: "01   CLT Physics Engine",
    badge: "[ 01 ]",
    title: "Classical Lamination Theory & Tsai-Wu",
    desc: "Computes [A][B][D] stiffness matrices and ply-level stresses while enforcing symmetric ([B]=0) and balanced (+\u03b8/\u2212\u03b8) stacking constraints.",
    cta: "Explore Matrices",
    href: "/studio",
    metric: "15,000",
    label: "CLT Mechanics Samples",
  },
  {
    id: "mlp",
    menuLabel: "02   PyTorch MLP Surrogate",
    badge: "[ 02 ]",
    title: "PyTorch MLP Neural Surrogate",
    desc: "Trigonometric angle encoding (sin \u03b8, cos \u03b8) maps laminate architectures to structural failure responses with R\u00b2 = 0.987 in milliseconds.",
    cta: "View Benchmarks",
    href: "/benchmarks",
    metric: "34.7\u00d7",
    label: "Measured CPU Speedup",
  },
  {
    id: "nsga2",
    menuLabel: "03   NSGA-II Optimizer",
    badge: "[ 03 ]",
    title: "NSGA-II Multi-Objective Optimizer",
    desc: "Evolutionary crossover and mutation across billions of ply combinations to simultaneously minimize laminate weight and maximize failure load capacity.",
    cta: "Run Optimizer",
    href: "/studio",
    metric: "+95.8%",
    label: "Peak Load-to-Weight Gain",
  },
];

export function ArchitectureDeck() {
  const [activeStep, setActiveStep] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stepRef = useRef(0);
  const visibleRef = useRef(true);

  useEffect(() => {
    stepRef.current = activeStep;
  }, [activeStep]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let rafId = 0;

    const syncSize = () => {
      const w = Math.max(10, container.clientWidth);
      const h = Math.max(10, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(w * dpr);
      const targetH = Math.floor(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      return { w, h, dpr };
    };

    const drawOnce = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const { w, h, dpr } = syncSize();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Subtle aerospace background coordinate grid inside visual panel
      ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
      ctx.lineWidth = 1;
      for (let gx = 28; gx < w; gx += 36) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 28; gy < h; gy += 36) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      const t = performance.now() * 0.001;
      const step = stepRef.current;

      if (step === 0) {
        const cx = w / 2;
        const cy = h / 2;
        ctx.font = '11px "JetBrains Mono", monospace';
        ctx.textAlign = "center";

        const blocks = [
          { label: "[A] Matrix", x: cx - 94, y: cy - 66, col: "#06b6d4" },
          { label: "[B] = 0", x: cx, y: cy - 66, col: "#10b981" },
          { label: "[D] Matrix", x: cx + 94, y: cy - 66, col: "#f97316" },
        ];
        blocks.forEach((b, i) => {
          const pulse = 0.65 + 0.35 * Math.sin(t * 2.2 + i);
          ctx.fillStyle = "rgba(17, 17, 20, 0.9)";
          ctx.fillRect(b.x - 40, b.y - 22, 80, 44);
          ctx.strokeStyle = b.col;
          ctx.lineWidth = 1.25;
          ctx.globalAlpha = pulse;
          ctx.strokeRect(b.x - 40, b.y - 22, 80, 44);
          ctx.fillStyle = "#f4f4f5";
          ctx.globalAlpha = 1;
          ctx.fillText(b.label, b.x, b.y + 4);
        });

        const plyCols = ["#06b6d4", "#f97316", "#fb7185", "#10b981"];
        for (let i = 0; i < 4; i++) {
          const off = 14 + i * 16 + Math.sin(t * 2 + i) * 2;
          ctx.fillStyle = plyCols[i];
          ctx.globalAlpha = 0.85;
          ctx.fillRect(cx - 108, cy + 52 - off, 216, 7);
          ctx.fillRect(cx - 108, cy + 52 + off - 7, 216, 7);
        }
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "#f4f4f5";
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(cx - 130, cy + 52);
        ctx.lineTo(cx + 130, cy + 52);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillStyle = "#a1a1aa";
        ctx.fillText("MID-PLANE SYMMETRY (z = 0)", cx, h - 22);
      } else if (step === 1) {
        const layers = [4, 6, 6, 2];
        const xs = [w * 0.16, w * 0.4, w * 0.64, w * 0.86];
        const nodes = layers.map((cnt, li) =>
          Array.from({ length: cnt }, (_, ni) => ({
            x: xs[li],
            y: ((h - 36) / (cnt + 1)) * (ni + 1) + 8,
          }))
        );

        for (let l = 0; l < nodes.length - 1; l++) {
          nodes[l].forEach((a, ai) => {
            nodes[l + 1].forEach((b, bi) => {
              const wave = Math.sin(t * 3 - l * 1.2 + ai * 0.4 + bi * 0.3);
              ctx.strokeStyle = wave > 0.35 ? "#f97316" : "#27272a";
              ctx.globalAlpha = wave > 0.35 ? 0.82 : 0.45;
              ctx.lineWidth = wave > 0.35 ? 1.5 : 0.85;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            });
          });
        }

        nodes.forEach((layer, li) => {
          layer.forEach((n) => {
            ctx.globalAlpha = 1;
            ctx.fillStyle = li === 0 ? "#06b6d4" : li === 3 ? "#10b981" : "#f4f4f5";
            ctx.beginPath();
            ctx.arc(n.x, n.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
          });
        });

        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillStyle = "#a1a1aa";
        ctx.textAlign = "center";
        ctx.fillText("sin θ, cos θ", xs[0], h - 18);
        ctx.fillText("Residual MLP", (xs[1] + xs[2]) / 2, h - 18);
        ctx.fillText("Capacity / TW", xs[3], h - 18);
      } else {
        const pad = 48;
        ctx.strokeStyle = "#3f3f46";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad, pad);
        ctx.lineTo(pad, h - pad);
        ctx.lineTo(w - pad, h - pad);
        ctx.stroke();

        ctx.fillStyle = "#52525b";
        for (let i = 0; i < 24; i++) {
          const px = pad + 26 + ((i * 37) % Math.max(40, w - pad * 2 - 40));
          const py = h - pad - 18 - ((i * 23) % Math.max(40, h - pad * 2 - 70));
          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = "#06b6d4";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const u = i / 24;
          const x = pad + 18 + u * (w - pad * 2 - 36);
          const y = h - pad - 20 - Math.pow(u, 0.45) * (h - pad * 2 - 42);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        const ku = 0.38;
        const kx = pad + 18 + ku * (w - pad * 2 - 36);
        const ky = h - pad - 20 - Math.pow(ku, 0.45) * (h - pad * 2 - 42);
        const r = 6 + Math.sin(t * 4) * 2.5;
        ctx.fillStyle = "rgba(249,115,22,0.28)";
        ctx.beginPath();
        ctx.arc(kx, ky, r + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.arc(kx, ky, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillStyle = "#f97316";
        ctx.textAlign = "left";
        ctx.fillText("KNEE-POINT", kx + 12, ky - 8);
        ctx.fillStyle = "#a1a1aa";
        ctx.fillText("Norm. Weight →", w - pad - 88, h - 18);
      }
    };

    const loop = () => {
      if (visibleRef.current) {
        drawOnce();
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

    const resizeObs = new ResizeObserver(() => {
      if (visibleRef.current) drawOnce();
    });
    resizeObs.observe(container);

    rafId = window.requestAnimationFrame(loop);

    return () => {
      observer.disconnect();
      resizeObs.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const current = HOW_STEPS[activeStep];

  return (
    <section id="how-it-works" className="relative py-16 sm:py-24 bg-transparent">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Sticky Step Menu */}
          <div className="lg:col-span-4 lg:sticky lg:top-28 space-y-2">
            {HOW_STEPS.map((item, idx) => {
              const isActive = idx === activeStep;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  className={`w-full text-left px-4 py-3.5 rounded-md border transition-all flex items-center justify-between font-mono text-xs uppercase tracking-wider ${
                    isActive
                      ? "glass-panel border-amber-600/60 dark:border-amber-500/60 text-slate-950 dark:text-zinc-100"
                      : "bg-transparent border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 hover:border-slate-900/20 dark:hover:border-white/20"
                  }`}
                >
                  <span>{item.menuLabel}</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isActive ? "bg-amber-600 dark:bg-amber-500" : "bg-slate-300 dark:bg-zinc-700"
                    }`}
                  />
                </button>
              );
            })}

            <div className="pt-6 px-2 hidden lg:block">
              <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-widest mb-2">
                Pipeline Flow
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                Exact physics generates the training manifold; the PyTorch MLP accelerates fitness
                queries; NSGA-II evolves Pareto-optimal layups verified by exact CLT.
              </p>
            </div>
          </div>

          {/* Right Split Feature Card */}
          <div className="lg:col-span-8">
            <div className="glass-panel rounded-md overflow-hidden grid grid-cols-1 md:grid-cols-2">
              <div className="p-8 sm:p-10 flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-900/10 dark:border-white/10">
                <div>
                  <div className="font-mono text-xs text-slate-500 dark:text-zinc-400 mb-4">
                    {current.badge}
                  </div>
                  <h2 className="font-serif text-3xl sm:text-4xl text-slate-950 dark:text-zinc-50 leading-tight mb-4">
                    {current.title}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed mb-7">
                    {current.desc}
                  </p>
                  <Link
                    href={current.href}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] border border-slate-900/15 dark:border-white/15 bg-slate-900 dark:bg-zinc-900 text-white dark:text-zinc-100 font-sans text-xs font-medium hover:bg-slate-800 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <span>{current.cta}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <div className="pt-10 mt-8 border-t border-slate-900/10 dark:border-white/10">
                  <div className="font-mono text-4xl sm:text-5xl font-semibold text-slate-950 dark:text-zinc-50 tracking-tight tabular-nums">
                    {current.metric}
                  </div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500 dark:text-zinc-400 mt-1">
                    {current.label}
                  </div>
                </div>
              </div>

              {/* Strictly Fixed-Height Canvas Container — prevents any DPR/resize layout feedback */}
              <div
                ref={containerRef}
                className="relative bg-[#0c0c0f] h-[420px] lg:h-[460px] w-full overflow-hidden"
              >
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(249,115,22,0.14),transparent_65%)] pointer-events-none" />
                <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
