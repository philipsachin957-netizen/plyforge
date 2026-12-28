"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { PlyForgeMark } from "@/components/Navbar";

const USE_CASES = [
  {
    title: "Aerospace Wing & Fuselage Skins",
    body: "Tailor 16- and 32-ply T300/5208 carbon/epoxy wing skins to resist high spanwise bending and torsional shear while eliminating cure-induced warping via [B] = 0 symmetry.",
    hudTitle: "AEROSPACE WING SKIN • T300/5208",
    hudMetric: "TORSIONAL SHEAR + AXIAL",
    col: "#f97316",
  },
  {
    title: "Motorsport Monocoque Chassis",
    body: "Maximize torsional rigidity per kilogram under combined cornering shear (Nxy) and impact loads, outperforming standard quasi-isotropic layups in load-to-weight efficiency.",
    hudTitle: "MOTORSPORT MONOCOQUE • CARBON",
    hudMetric: "MAX STIFFNESS / KG",
    col: "#06b6d4",
  },
  {
    title: "Wind Turbine & Marine Blades",
    body: "Optimize E-Glass/Epoxy spar caps and blade shells against fatigue-critical multi-axial aerodynamic loads while enforcing contiguous ply limits to suppress matrix micro-cracking.",
    hudTitle: "WIND TURBINE BLADE • E-GLASS",
    hudMetric: "FATIGUE + CONTIGUOUS LIMITS",
    col: "#10b981",
  },
];

const FAQ_ITEMS = [
  {
    q: "How does Inverse Generative Design differ from Forward ML?",
    a: "Traditional forward ML takes a manually guessed ply layup and outputs a single failure score, offering no design guidance. PlyForge inverts the workflow: you specify the target load envelope (Nx, Ny, Nxy) and our NSGA-II + MLP engine synthesizes an optimal, verified 3D stacking blueprint directly.",
  },
  {
    q: "Why are Symmetric ([B] = 0) and Balanced (+θ/−θ) constraints enforced?",
    a: "Mirror symmetry about the mid-plane forces the coupling stiffness matrix [B] to zero, preventing stretching-bending coupling and residual thermal warping during autoclave curing. Balanced stacking pairs every +θ ply with a −θ ply to eliminate shear-extension coupling.",
  },
  {
    q: "How accurate is the PyTorch MLP Neural Surrogate compared to exact CLT?",
    a: "Trained on 15,000 exact Classical Lamination Theory mechanics samples using trigonometric angle encoding (sin θ, cos θ), the MLP surrogate achieves R² = 0.987 validation accuracy at 34.7× speedup. Every final Pareto-optimal layup is then re-verified by exact CLT + Tsai-Wu.",
  },
  {
    q: "What is the Knee-Point on the NSGA-II Pareto-Optimal Frontier?",
    a: "Minimizing laminate weight and maximizing failure load capacity are conflicting objectives. NSGA-II evolves a frontier of non-dominated solutions; the Knee-Point represents the mathematically optimal Utopia trade-off where further weight reduction would cause a disproportionate drop in load capacity.",
  },
  {
    q: "How does PlyForge handle Custom Materials or Bending Moments?",
    a: "When you switch to Custom Material constants or apply non-zero bending moments (Mx, My, Mxy), smart routing automatically engages Exact CLT Mode, computing full [A][B][D] inversion directly so predictions remain physically exact outside the pre-trained surrogate manifold.",
  },
  {
    q: "What are the planned next steps for physical validation?",
    a: "Upcoming milestones include experimental coupon fabrication and tensile/shear testing to benchmark solver predictions against physical failure loads, expanding the prepreg material library, and embedding additional aerospace manufacturing rules directly into the NSGA-II genetic operators.",
  },
];

export function UseCasesAndFaq() {
  const [activeUc, setActiveUc] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const ucContainerRef = useRef<HTMLDivElement>(null);
  const ucCanvasRef = useRef<HTMLCanvasElement>(null);
  const ucRef = useRef(0);
  const visibleRef = useRef(true);

  useEffect(() => {
    ucRef.current = activeUc;
  }, [activeUc]);

  useEffect(() => {
    const container = ucContainerRef.current;
    const canvas = ucCanvasRef.current;
    if (!container || !canvas) return;

    let rafId = 0;

    const renderUc = () => {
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
        const cx = w / 2;
        const cy = h / 2 - 14;
        const t = performance.now() * 0.001;
        const idx = ucRef.current;
        const accent = USE_CASES[idx].col;

        ctx.clearRect(0, 0, w, h);
        const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.min(w, h) * 0.55);
        grad.addColorStop(0, accent + "38");
        grad.addColorStop(1, "transparent");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 7; i++) {
          ctx.save();
          ctx.translate(cx, cy);
          const rot = t * 0.25 + i * (idx === 0 ? 0.16 : idx === 1 ? 0.32 : 0.45);
          ctx.rotate(rot);
          ctx.globalAlpha = 0.25 + (i / 7) * 0.6;
          if (idx === 0) {
            ctx.beginPath();
            ctx.ellipse(0, 0, 125 - i * 10, 34 + i * 4, 0, 0, Math.PI * 2);
            ctx.stroke();
          } else if (idx === 1) {
            const r = 45 + i * 16;
            ctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const a = (k * Math.PI) / 3;
              const x = Math.cos(a) * r;
              const y = Math.sin(a) * r;
              if (k === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.moveTo(-110 + i * 10, 0);
            ctx.quadraticCurveTo(0, -65 + i * 14, 110 - i * 10, 0);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }
    };

    const loop = () => {
      if (visibleRef.current) {
        renderUc();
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

  const currentUc = USE_CASES[activeUc];

  return (
    <>
      {/* Use Cases Section */}
      <section
        id="use-cases"
        className="py-24 sm:py-32 bg-transparent border-t border-black/[0.08] dark:border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-14">
            <h2 className="font-serif text-4xl sm:text-6xl text-zinc-950 dark:text-zinc-50 tracking-tight">
              Built for next-gen structural engineering
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-3">
              {USE_CASES.map((uc, idx) => {
                const isOpen = idx === activeUc;
                return (
                  <div
                    key={uc.title}
                    className={`accordion-item glass-panel rounded-md transition-colors ${
                      isOpen ? "open" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveUc(idx)}
                      className="w-full px-6 py-5 flex items-center justify-between text-left"
                    >
                      <span className="font-medium text-zinc-950 dark:text-zinc-100">{uc.title}</span>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400">
                        {isOpen ? "−" : "+"}
                      </span>
                    </button>
                    <div className="accordion-content">
                      <div className="accordion-inner px-6 pb-5 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {uc.body}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-6">
              <div
                ref={ucContainerRef}
                className="relative rounded-md overflow-hidden border border-black/15 dark:border-white/10 bg-[#0d0d11] h-[380px] sm:h-[420px] w-full shadow-2xl"
              >
                <canvas ref={ucCanvasRef} className="absolute inset-0 w-full h-full block" />
                <div className="absolute bottom-4 left-4 right-4 px-4 py-2.5 rounded-[4px] bg-zinc-950/85 border border-white/10 backdrop-blur-md flex items-center justify-between font-mono text-[11px]">
                  <span className="text-zinc-200">{currentUc.hudTitle}</span>
                  <span style={{ color: currentUc.col }}>{currentUc.hudMetric}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section
        id="faq"
        className="py-24 sm:py-32 bg-transparent border-t border-black/[0.08] dark:border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 lg:sticky lg:top-28">
              <h2 className="font-serif text-4xl sm:text-6xl text-zinc-950 dark:text-zinc-50 leading-tight">
                Questions?
                <br />
                We&rsquo;re here to help
              </h2>
            </div>

            <div className="lg:col-span-7 divide-y divide-black/[0.09] dark:divide-white/10 border-t border-b border-black/[0.09] dark:border-white/10">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className={`accordion-item ${isOpen ? "open" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq((prev) => (prev === idx ? null : idx))}
                      className="w-full py-5 flex items-center justify-between text-left gap-4"
                    >
                      <span className="text-base text-zinc-950 dark:text-zinc-100 font-medium">
                        {item.q}
                      </span>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400 text-lg shrink-0">
                        {isOpen ? "−" : "+"}
                      </span>
                    </button>
                    <div className="accordion-content">
                      <div className="accordion-inner pb-5 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {item.a}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Iridescent Horizon Footer CTA */}
      <footer className="relative pt-32 pb-12 footer-horizon border-t border-black/[0.09] dark:border-white/10 overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-end justify-center pointer-events-none opacity-35"
        >
          <svg width="520" height="320" viewBox="0 0 520 320" fill="none">
            <polygon points="260,30 460,290 60,290" stroke="rgba(161,161,170,0.38)" strokeWidth="1" />
            <polygon points="260,90 390,290 130,290" stroke="rgba(217,119,6,0.4)" strokeWidth="1" />
            <line x1="260" y1="30" x2="260" y2="290" stroke="rgba(6,182,212,0.3)" strokeWidth="1" />
          </svg>
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-serif text-5xl sm:text-7xl text-zinc-950 dark:text-zinc-50 tracking-tight mb-7">
            Ready to optimize your layup?
          </h2>
          <Link
            href="/studio"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-[4px] bg-zinc-950 dark:bg-zinc-100 text-zinc-50 dark:text-zinc-950 font-sans text-xs font-medium hover:bg-zinc-800 dark:hover:bg-white transition-all shadow-[0_4px_24px_rgba(217,119,6,0.25)]"
          >
            Launch 3D Studio
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>

          <div className="mt-28 pt-8 border-t border-black/[0.09] dark:border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-left">
            <div className="flex items-center gap-2.5">
              <PlyForgeMark size={20} />
              <span className="font-sans font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                PlyForge
              </span>
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center">
              RV College of Engineering &bull; Theme 2: Smart &amp; AI Materials
            </div>
            <div className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 text-center md:text-right">
              Deb et al. 2002 &bull; Jones 1999 &bull; Tsai &amp; Wu 1971
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
