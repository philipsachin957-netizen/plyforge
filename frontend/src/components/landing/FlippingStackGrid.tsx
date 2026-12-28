"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";

interface GridTile {
  title: string;
  subtitle: string;
  accent: string;
  visual: React.ReactNode;
}

const FRONT_TOOLS: GridTile[] = [
  {
    title: "PyTorch",
    subtitle: "MLP Surrogate",
    accent: "#f97316",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <path d="M22 14L70 10M22 29L70 29M22 44L70 48M22 14L70 29M22 44L70 29M70 10L118 22M70 29L118 22M70 29L118 38M70 48L118 38" stroke="#f97316" strokeOpacity="0.35" strokeWidth="1.2" />
        {[
          [22, 14],
          [22, 29],
          [22, 44],
          [70, 10],
          [70, 29],
          [70, 48],
          [118, 22],
          [118, 38],
        ].map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={idx >= 6 ? 4 : 3.2}
            fill={idx >= 6 ? "#10b981" : idx >= 3 ? "#f97316" : "#06b6d4"}
            className="animate-pulse"
          />
        ))}
      </svg>
    ),
  },
  {
    title: "FastAPI",
    subtitle: "Live WS Engine",
    accent: "#06b6d4",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <circle cx="70" cy="29" r="24" stroke="#06b6d4" strokeOpacity="0.18" strokeWidth="1" />
        <circle cx="70" cy="29" r="16" stroke="#06b6d4" strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="4 3" />
        <circle cx="70" cy="29" r="9" fill="rgba(6,182,212,0.16)" stroke="#06b6d4" strokeWidth="1.3" />
        <path d="M72 21L65 30H70L68 37L75 28H70L72 21Z" fill="#06b6d4" />
        <circle cx="24" cy="29" r="2.2" fill="#06b6d4" className="animate-ping" />
        <circle cx="116" cy="29" r="2.2" fill="#10b981" className="animate-pulse" />
      </svg>
    ),
  },
  {
    title: "Next.js",
    subtitle: "App Router UI",
    accent: "#f4f4f5",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <rect x="22" y="10" width="96" height="38" rx="6" fill="rgba(24,24,27,0.8)" stroke="rgba(255,255,255,0.16)" />
        <rect x="28" y="15" width="32" height="5" rx="2" fill="#f4f4f5" fillOpacity="0.85" />
        <rect x="28" y="25" width="24" height="16" rx="2.5" fill="rgba(6,182,212,0.2)" stroke="#06b6d4" strokeWidth="0.9" />
        <rect x="56" y="25" width="54" height="16" rx="2.5" fill="rgba(249,115,22,0.14)" stroke="#f97316" strokeWidth="0.9" />
      </svg>
    ),
  },
  {
    title: "Three.js / R3F",
    subtitle: "3D Ply Viewport",
    accent: "#fb7185",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <polygon points="70,8 104,22 70,36 36,22" fill="rgba(251,113,133,0.18)" stroke="#fb7185" strokeWidth="1.3" />
        <polygon points="36,22 70,36 70,52 36,38" fill="rgba(6,182,212,0.14)" stroke="#06b6d4" strokeWidth="1.1" />
        <polygon points="104,22 70,36 70,52 104,38" fill="rgba(249,115,22,0.16)" stroke="#f97316" strokeWidth="1.1" />
      </svg>
    ),
  },
  {
    title: "NumPy",
    subtitle: "Vectorized CLT",
    accent: "#06b6d4",
    visual: (
      <div className="grid grid-cols-3 gap-1 w-24 mx-auto">
        {["Q11", "Q12", "0", "Q12", "Q22", "0", "0", "0", "Q66"].map((cell, i) => (
          <div
            key={i}
            className={`h-4 rounded-[3px] border text-[8px] font-mono flex items-center justify-center ${
              cell === "0"
                ? "border-white/[0.06] bg-zinc-900/60 text-zinc-500"
                : "border-cyan-500/35 bg-cyan-500/15 text-cyan-300"
            }`}
          >
            {cell}
          </div>
        ))}
      </div>
    ),
  },
  {
    title: "pymoo",
    subtitle: "NSGA-II Search",
    accent: "#10b981",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <path d="M24 46H118M24 46V10" stroke="#3f3f46" strokeWidth="1" />
        <circle cx="48" cy="40" r="2" fill="#52525b" />
        <circle cx="72" cy="36" r="2" fill="#52525b" />
        <circle cx="94" cy="30" r="2" fill="#52525b" />
        <path d="M32 41C48 24 76 16 112 13" stroke="#10b981" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="46" cy="29" r="2.8" fill="#06b6d4" />
        <circle cx="70" cy="19.5" r="3.8" fill="#f97316" className="animate-pulse" />
        <circle cx="102" cy="14" r="2.8" fill="#10b981" />
      </svg>
    ),
  },
  {
    title: "Tailwind CSS",
    subtitle: "Design System",
    accent: "#06b6d4",
    visual: (
      <div className="w-28 mx-auto space-y-2">
        <div className="flex gap-1.5 justify-center">
          <span className="h-3 w-7 rounded-full bg-cyan-400/30 border border-cyan-400/50" />
          <span className="h-3 w-7 rounded-full bg-orange-400/30 border border-orange-400/50" />
          <span className="h-3 w-7 rounded-full bg-rose-400/30 border border-rose-400/50" />
        </div>
        <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-cyan-400 via-orange-400 to-rose-400 opacity-80" />
        <div className="flex justify-between font-mono text-[8px] text-zinc-400">
          <span>#09090b</span>
          <span>tokens</span>
        </div>
      </div>
    ),
  },
  {
    title: "ReportLab",
    subtitle: "PDF Reports",
    accent: "#f97316",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <rect x="44" y="8" width="52" height="42" rx="4" fill="rgba(24,24,27,0.9)" stroke="rgba(255,255,255,0.16)" />
        <line x1="52" y1="17" x2="88" y2="17" stroke="#f97316" strokeWidth="2" strokeLinecap="round" />
        <line x1="52" y1="24" x2="84" y2="24" stroke="#52525b" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="52" y1="30" x2="78" y2="30" stroke="#52525b" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="52" y1="36" x2="86" y2="36" stroke="#06b6d4" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="52" y="41" width="18" height="4" rx="1" fill="#10b981" fillOpacity="0.6" />
      </svg>
    ),
  },
  {
    title: "Recharts",
    subtitle: "Pareto Telemetry",
    accent: "#fb7185",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <path d="M20 46H120" stroke="#27272a" strokeWidth="1" />
        <path d="M22 40L44 28L66 33L90 16L116 12" stroke="#fb7185" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M22 40L44 28L66 33L90 16L116 12V46H22V40Z" fill="rgba(251,113,133,0.12)" />
        <circle cx="90" cy="16" r="3.2" fill="#f97316" className="animate-pulse" />
      </svg>
    ),
  },
  {
    title: "KaTeX",
    subtitle: "Mechanics Math",
    accent: "#f97316",
    visual: (
      <div className="flex items-center justify-center gap-1.5 font-mono text-xs text-zinc-200">
        <span className="text-orange-400 text-lg">[</span>
        <span className="px-2 py-1 rounded bg-orange-500/10 border border-orange-500/30 text-[10px] text-orange-200">
          ∫ σ·dz
        </span>
        <span className="text-orange-400 text-lg">]</span>
      </div>
    ),
  },
];

const BACK_INSPIRATIONS: GridTile[] = [
  {
    title: "CLT [A][B][D]",
    subtitle: "Laminate Mechanics",
    accent: "#06b6d4",
    visual: (
      <div className="flex items-center justify-center gap-1.5 font-mono text-[10px]">
        <span className="px-2 py-2 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-300">
          [A]
        </span>
        <span className="px-2 py-2 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
          [B]=0
        </span>
        <span className="px-2 py-2 rounded border border-orange-500/40 bg-orange-500/10 text-orange-300">
          [D]
        </span>
      </div>
    ),
  },
  {
    title: "Tsai-Wu (1971)",
    subtitle: "Failure Tensor",
    accent: "#fb7185",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <line x1="20" y1="29" x2="120" y2="29" stroke="#27272a" strokeWidth="1" />
        <line x1="70" y1="6" x2="70" y2="52" stroke="#27272a" strokeWidth="1" />
        <ellipse cx="70" cy="29" rx="34" ry="15" transform="rotate(-18 70 29)" fill="rgba(251,113,133,0.12)" stroke="#fb7185" strokeWidth="1.5" />
        <circle cx="80" cy="24" r="3" fill="#10b981" className="animate-pulse" />
      </svg>
    ),
  },
  {
    title: "Deb et al. (2002)",
    subtitle: "Elitist NSGA-II",
    accent: "#10b981",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <path d="M30 44C46 28 72 22 108 16" stroke="#10b981" strokeWidth="1.4" strokeDasharray="3 2" />
        <path d="M38 48C54 34 80 28 114 23" stroke="#06b6d4" strokeOpacity="0.45" strokeWidth="1.2" />
        <circle cx="44" cy="33" r="3" fill="#10b981" />
        <circle cx="72" cy="23" r="3.5" fill="#f97316" className="animate-pulse" />
        <circle cx="102" cy="17" r="3" fill="#10b981" />
      </svg>
    ),
  },
  {
    title: "Jones (1999)",
    subtitle: "Composite Theory",
    accent: "#f97316",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <circle cx="70" cy="29" r="20" stroke="#3f3f46" strokeWidth="1.2" />
        <line x1="70" y1="29" x2="90" y2="29" stroke="#06b6d4" strokeWidth="1.5" />
        <line x1="70" y1="29" x2="84" y2="15" stroke="#f97316" strokeWidth="1.8" />
        <line x1="70" y1="29" x2="70" y2="9" stroke="#10b981" strokeWidth="1.5" />
        <circle cx="70" cy="29" r="2.5" fill="#f4f4f5" />
      </svg>
    ),
  },
  {
    title: "T300 / 5208",
    subtitle: "Aerospace Carbon",
    accent: "#06b6d4",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <rect x="28" y="10" width="84" height="38" rx="5" fill="rgba(17,17,20,0.9)" stroke="#06b6d4" strokeOpacity="0.35" />
        <path d="M36 44L68 12M52 44L84 12M68 44L100 12M36 14L68 46M52 14L84 46M68 14L100 46" stroke="#06b6d4" strokeOpacity="0.5" strokeWidth="1.3" />
      </svg>
    ),
  },
  {
    title: "E-Glass / Epoxy",
    subtitle: "Structural Fiber",
    accent: "#10b981",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <path d="M22 18Q70 10 118 18" stroke="#10b981" strokeOpacity="0.7" strokeWidth="2" />
        <path d="M22 29Q70 21 118 29" stroke="#06b6d4" strokeOpacity="0.65" strokeWidth="2" />
        <path d="M22 40Q70 32 118 40" stroke="#10b981" strokeOpacity="0.5" strokeWidth="2" />
      </svg>
    ),
  },
  {
    title: "Symmetric [B]=0",
    subtitle: "Zero-Warp Coupling",
    accent: "#10b981",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <rect x="30" y="11" width="80" height="5" rx="1.5" fill="#06b6d4" fillOpacity="0.75" />
        <rect x="30" y="19" width="80" height="5" rx="1.5" fill="#f97316" fillOpacity="0.75" />
        <line x1="22" y1="29" x2="118" y2="29" stroke="#f4f4f5" strokeOpacity="0.55" strokeDasharray="4 3" />
        <rect x="30" y="34" width="80" height="5" rx="1.5" fill="#f97316" fillOpacity="0.75" />
        <rect x="30" y="42" width="80" height="5" rx="1.5" fill="#06b6d4" fillOpacity="0.75" />
      </svg>
    ),
  },
  {
    title: "sin θ / cos θ",
    subtitle: "Periodic Encoding",
    accent: "#f97316",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <line x1="20" y1="29" x2="120" y2="29" stroke="#27272a" strokeWidth="1" />
        <path d="M20 29C32 9 48 9 60 29C72 49 88 49 100 29C108 16 114 14 120 20" stroke="#f97316" strokeWidth="1.8" />
        <path d="M20 15C32 15 44 45 58 45C72 45 84 13 98 13C108 13 114 24 120 34" stroke="#06b6d4" strokeOpacity="0.75" strokeWidth="1.4" />
      </svg>
    ),
  },
  {
    title: "Pareto Front",
    subtitle: "Trade-off Optima",
    accent: "#f97316",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <path d="M24 46H118M24 46V10" stroke="#3f3f46" strokeWidth="1" />
        <path d="M32 42C44 22 72 15 112 13" stroke="#06b6d4" strokeWidth="2" />
        <circle cx="62" cy="20" r="7" fill="rgba(249,115,22,0.22)" />
        <circle cx="62" cy="20" r="3.5" fill="#f97316" className="animate-pulse" />
      </svg>
    ),
  },
  {
    title: "Inverse Design",
    subtitle: "Load-to-Blueprint",
    accent: "#fb7185",
    visual: (
      <svg width="100%" height="58" viewBox="0 0 140 58" fill="none" aria-hidden="true">
        <path d="M22 29H58M58 29L50 22M58 29L50 36" stroke="#fb7185" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="74" y="13" width="44" height="6" rx="1.5" fill="#06b6d4" fillOpacity="0.8" />
        <rect x="74" y="22" width="44" height="6" rx="1.5" fill="#f97316" fillOpacity="0.8" />
        <rect x="74" y="31" width="44" height="6" rx="1.5" fill="#fb7185" fillOpacity="0.8" />
        <rect x="74" y="40" width="44" height="6" rx="1.5" fill="#10b981" fillOpacity="0.8" />
      </svg>
    ),
  },
];

export function FlippingStackGrid() {
  const [showInspirations, setShowInspirations] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(gridRef, { amount: 0.2, once: false });
  const triggeredOnceRef = useRef(false);

  // Trigger initial wave flip immediately when user scrolls grid into view
  useEffect(() => {
    if (!isInView) return;

    if (!triggeredOnceRef.current) {
      triggeredOnceRef.current = true;
      const initialTimer = window.setTimeout(() => {
        setShowInspirations(true);
      }, 280);
      return () => window.clearTimeout(initialTimer);
    }

    const cycleTimer = window.setInterval(() => {
      setShowInspirations((prev) => !prev);
    }, 4800);
    return () => window.clearInterval(cycleTimer);
  }, [isInView]);

  return (
    <section
      id="stack-grid"
      className="relative w-full border-t border-black/[0.08] dark:border-white/[0.06] bg-[#F6F5F1] dark:bg-[#09090b] py-24 sm:py-32 overflow-x-clip transition-colors duration-300"
    >
      {/* Continuous atmospheric thermal-horizon lighting + subtle coordinate grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 dark:opacity-100 opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 68% 44% at 50% 0%, rgba(249, 115, 22, 0.2) 0%, rgba(251, 113, 133, 0.1) 36%, rgba(14, 58, 96, 0.14) 64%, rgba(9, 9, 11, 0) 84%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(ellipse 80% 75% at 50% 45%, #000 20%, transparent 85%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 80% 75% at 50% 45%, #000 20%, transparent 85%)",
        }}
      />

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <h2 className="font-serif text-4xl sm:text-5xl text-zinc-950 dark:text-zinc-50 tracking-tight">
              Engineered Stack &amp; Aerospace Foundations
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2.5 max-w-xl leading-relaxed">
              From PyTorch neural surrogates and vectorized Classical Lamination Theory to real-time
              3D ply inspection.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-md bg-white/80 dark:bg-zinc-950/90 border border-black/[0.09] dark:border-white/[0.08] font-sans text-xs shrink-0">
            <button
              type="button"
              onClick={() => setShowInspirations(false)}
              className={`px-3 py-1.5 rounded-[4px] font-medium transition-all ${
                !showInspirations
                  ? "bg-zinc-950 dark:bg-zinc-100 text-zinc-50 dark:text-zinc-950"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              Tools &amp; Stack
            </button>
            <button
              type="button"
              onClick={() => setShowInspirations(true)}
              className={`px-3 py-1.5 rounded-[4px] font-medium transition-all ${
                showInspirations
                  ? "bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-600/40 dark:border-amber-500/40"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              Physics &amp; Inspirations
            </button>
          </div>
        </div>

        {/* 5-col x 2-row Staggered 3D Domino Wave-Flip Grid */}
        <div ref={gridRef} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {FRONT_TOOLS.map((front, idx) => {
            const back = BACK_INSPIRATIONS[idx];
            const row = Math.floor(idx / 5);
            const col = idx % 5;
            const staggerDelay = col * 0.085 + row * 0.16;

            return (
              <div
                key={front.title}
                className="group h-[172px] w-full"
                style={{ perspective: "1100px" }}
              >
                <motion.div
                  animate={{ rotateY: showInspirations ? 180 : 0 }}
                  transition={{
                    duration: 0.68,
                    delay: staggerDelay,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{ transformStyle: "preserve-3d" }}
                  className="relative w-full h-full transition-transform duration-300 group-hover:-translate-y-1"
                >
                  {/* Front Face */}
                  <div
                    style={{ backfaceVisibility: "hidden" }}
                    className="glass-panel absolute inset-0 rounded-xl group-hover:border-amber-600/45 dark:group-hover:border-orange-500/45 p-4 flex flex-col justify-between transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight">
                        {front.title}
                      </span>
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: front.accent }}
                      />
                    </div>
                    <div className="flex items-center justify-center my-1">{front.visual}</div>
                    <div className="font-mono text-[10px] text-zinc-600 dark:text-zinc-400">
                      {front.subtitle}
                    </div>
                  </div>

                  {/* Back Face */}
                  <div
                    style={{
                      backfaceVisibility: "hidden",
                      transform: "rotateY(180deg)",
                    }}
                    className="glass-panel absolute inset-0 rounded-xl group-hover:border-amber-600/45 dark:group-hover:border-cyan-400/45 p-4 flex flex-col justify-between transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight">
                        {back.title}
                      </span>
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: back.accent }}
                      />
                    </div>
                    <div className="flex items-center justify-center my-1">{back.visual}</div>
                    <div className="font-mono text-[10px] text-zinc-600 dark:text-zinc-400">
                      {back.subtitle}
                    </div>
                  </div>
                </motion.div>
              </div>
            );
          })}
        </div>

        <p className="mt-10 text-center font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">
          Built on exact aerospace mechanics &amp; inverse generative AI &mdash; RV College of
          Engineering
        </p>
      </div>
    </section>
  );
}
