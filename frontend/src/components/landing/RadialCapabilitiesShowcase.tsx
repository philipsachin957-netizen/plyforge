"use client";

import Link from "next/link";
import { useRef } from "react";
import { motion, useScroll, useSpring, useTransform, type MotionValue } from "framer-motion";
import { ArrowUpRight } from "lucide-react";

interface RadialCardConfig {
  id: string;
  title: string;
  tag: string;
  anchorClass: string;
  pullX: number; // inward offset toward center at progress=0
  pullY: number;
  settleX: number; // gentle outward parallax at progress=1
  settleY: number;
  preview: React.ReactNode;
}

const RADIAL_CARDS: RadialCardConfig[] = [
  {
    id: "inverse",
    title: "Inverse Layup Synthesis",
    tag: "Load → Blueprint",
    anchorClass: "top-[11%] left-[4.5%] xl:left-[7%]",
    pullX: 210,
    pullY: 140,
    settleX: -14,
    settleY: -10,
    preview: (
      <div className="mt-2 rounded-lg bg-zinc-900/80 border border-white/[0.07] p-2 font-mono text-[10px] space-y-1">
        <div className="flex justify-between text-zinc-400">
          <span>Nx=450, Ny=140</span>
          <span className="text-orange-400">→</span>
        </div>
        <div className="text-cyan-300 font-semibold">[0 / 45 / -45 / 90]s</div>
      </div>
    ),
  },
  {
    id: "explode",
    title: "Interactive 3D Ply Explosion",
    tag: "WebGL Inspector",
    anchorClass: "top-[32%] left-[2%] xl:left-[3.5%]",
    pullX: 240,
    pullY: 55,
    settleX: -18,
    settleY: -4,
    preview: (
      <div className="mt-2 rounded-lg bg-zinc-900/80 border border-white/[0.07] p-2 flex items-center justify-center">
        <svg width="136" height="40" viewBox="0 0 136 40" fill="none" aria-hidden="true">
          <path d="M20 8L68 2L116 8L68 14L20 8Z" fill="#06b6d4" fillOpacity="0.28" stroke="#06b6d4" />
          <path d="M20 16L68 10L116 16L68 22L20 16Z" fill="#f97316" fillOpacity="0.28" stroke="#f97316" />
          <path d="M20 24L68 18L116 24L68 30L20 24Z" fill="#fb7185" fillOpacity="0.28" stroke="#fb7185" />
          <path d="M20 32L68 26L116 32L68 38L20 32Z" fill="#10b981" fillOpacity="0.28" stroke="#10b981" />
        </svg>
      </div>
    ),
  },
  {
    id: "pareto",
    title: "Live NSGA-II Pareto Front",
    tag: "Multi-Objective",
    anchorClass: "top-[53%] left-[2%] xl:left-[3.5%]",
    pullX: 240,
    pullY: -45,
    settleX: -18,
    settleY: 4,
    preview: (
      <div className="mt-2 rounded-lg bg-zinc-900/80 border border-white/[0.07] p-2">
        <svg width="142" height="40" viewBox="0 0 142 40" fill="none" aria-hidden="true">
          <path d="M10 34H132M10 34V5" stroke="#3f3f46" strokeWidth="1" />
          <path d="M20 30C44 18 76 12 124 8" stroke="#06b6d4" strokeWidth="1.6" />
          <circle cx="34" cy="23" r="2.2" fill="#06b6d4" />
          <circle cx="68" cy="14" r="3.8" fill="#f97316" />
          <circle cx="110" cy="9.5" r="2.2" fill="#06b6d4" />
        </svg>
      </div>
    ),
  },
  {
    id: "abd",
    title: "Exact [A][B][D] Matrices",
    tag: "CLT Verification",
    anchorClass: "top-[74%] left-[4.5%] xl:left-[7%]",
    pullX: 210,
    pullY: -135,
    settleX: -14,
    settleY: 10,
    preview: (
      <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[8.5px] tabular-nums">
        {["1.92e8", "1.48e7", "0.00", "1.48e7", "4.18e7", "0.00", "[B]=0", "[B]=0", "[B]=0"].map(
          (val, idx) => (
            <div
              key={idx}
              className={`px-1 py-0.5 rounded text-center border ${
                val === "[B]=0"
                  ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                  : "bg-zinc-900/80 border-white/[0.06] text-zinc-300"
              }`}
            >
              {val}
            </div>
          )
        )}
      </div>
    ),
  },
  {
    id: "warp",
    title: "Flat vs. Warped Deformation",
    tag: "[B]=0 vs [B]≠0",
    anchorClass: "top-[11%] right-[4.5%] xl:right-[7%]",
    pullX: -210,
    pullY: 140,
    settleX: 14,
    settleY: -10,
    preview: (
      <div className="mt-2 rounded-lg bg-zinc-900/80 border border-white/[0.07] p-2 space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[8.5px]">
          <span className="text-emerald-400">SYM FLAT</span>
          <span className="text-rose-400">ASYM WARP</span>
        </div>
        <svg width="142" height="22" viewBox="0 0 142 22" fill="none" aria-hidden="true">
          <line x1="6" y1="7" x2="64" y2="7" stroke="#10b981" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M78 15Q106 2 136 15" stroke="#fb7185" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </div>
    ),
  },
  {
    id: "tsaiwu",
    title: "Ply-by-Ply Tsai-Wu Inspector",
    tag: "Margin < 1.0",
    anchorClass: "top-[32%] right-[2%] xl:right-[3.5%]",
    pullX: -240,
    pullY: 55,
    settleX: 18,
    settleY: -4,
    preview: (
      <div className="mt-2 rounded-lg bg-zinc-900/80 border border-white/[0.07] p-2 space-y-1 font-mono text-[8.5px]">
        {[
          { ply: "#1 0°", pct: 42, col: "#06b6d4" },
          { ply: "#2 +45°", pct: 58, col: "#f97316" },
          { ply: "#3 90°", pct: 74, col: "#10b981" },
        ].map((row) => (
          <div key={row.ply} className="flex items-center gap-2">
            <span className="w-11 text-zinc-400">{row.ply}</span>
            <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{ width: `${row.pct}%`, backgroundColor: row.col }}
              />
            </div>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: "routing",
    title: "Custom Material & Bending",
    tag: "Smart Routing",
    anchorClass: "top-[53%] right-[2%] xl:right-[3.5%]",
    pullX: -240,
    pullY: -45,
    settleX: 18,
    settleY: 4,
    preview: (
      <div className="mt-2 rounded-lg bg-zinc-900/80 border border-white/[0.07] p-2 flex items-center justify-between gap-1 font-mono text-[8.5px]">
        <span className="px-2 py-1 rounded bg-orange-500/15 border border-orange-500/35 text-orange-300">
          PyTorch MLP
        </span>
        <span className="text-zinc-500">↔</span>
        <span className="px-2 py-1 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-300">
          Exact CLT
        </span>
      </div>
    ),
  },
  {
    id: "pdf",
    title: "1-Click PDF Report",
    tag: "ReportLab Export",
    anchorClass: "top-[74%] right-[4.5%] xl:right-[7%]",
    pullX: -210,
    pullY: -135,
    settleX: 14,
    settleY: 10,
    preview: (
      <div className="mt-2 rounded-lg bg-zinc-900/80 border border-white/[0.07] p-2 flex items-center justify-between font-mono text-[8.5px]">
        <div>
          <div className="text-zinc-200">plyforge_report.pdf</div>
          <div className="text-zinc-500 mt-0.5">[A][B][D] + Tsai-Wu</div>
        </div>
        <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-950 font-semibold">PDF</span>
      </div>
    ),
  },
];

function RadialBurstCard({
  card,
  progress,
}: {
  card: RadialCardConfig;
  progress: MotionValue<number>;
}) {
  const x = useTransform(
    progress,
    [0.0, 0.35, 0.85, 1.0],
    [card.pullX, 0, 0, card.settleX]
  );
  const y = useTransform(
    progress,
    [0.0, 0.35, 0.85, 1.0],
    [card.pullY, 0, 0, card.settleY]
  );
  const scale = useTransform(progress, [0.0, 0.35, 0.85, 1.0], [0.5, 1, 1, 1.03]);
  const opacity = useTransform(progress, [0.0, 0.25, 0.85, 1.0], [0, 1, 1, 0.94]);

  return (
    <motion.div
      style={{ x, y, scale, opacity }}
      className={`glass-panel hidden md:block absolute ${card.anchorClass} w-[196px] lg:w-[210px] rounded-xl p-3 pointer-events-none z-10`}
    >
      <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight">
        {card.title}
      </div>
      <div className="font-mono text-[9px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mt-0.5">
        {card.tag}
      </div>
      {card.preview}
    </motion.div>
  );
}

export function RadialCapabilitiesShowcase() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 130,
    damping: 26,
    mass: 0.3,
  });

  return (
    <section
      id="capabilities"
      ref={containerRef}
      className="relative h-auto md:h-[230vh] bg-[#F6F5F1] dark:bg-[#09090b] border-t border-black/[0.08] dark:border-white/[0.06] transition-colors duration-300"
    >
      <div className="md:sticky md:top-0 md:h-screen w-full overflow-hidden flex flex-col items-center justify-center py-24 md:py-0 px-4">
        {/* Warm thermal-sunset radial aura + faint engineering coordinate grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45 dark:opacity-100"
          style={{
            background:
              "radial-gradient(ellipse 56% 48% at 50% 50%, rgba(249, 115, 22, 0.2) 0%, rgba(251, 113, 133, 0.1) 34%, rgba(6, 182, 212, 0.08) 56%, rgba(9, 9, 11, 0) 80%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse 75% 70% at 50% 50%, #000 18%, transparent 82%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 75% 70% at 50% 50%, #000 18%, transparent 82%)",
          }}
        />

        {/* Desktop Perimeter Ring Cards */}
        {RADIAL_CARDS.map((card) => (
          <RadialBurstCard key={card.id} card={card} progress={smoothProgress} />
        ))}

        {/* Center Pinned Headline & CTAs (constrained max-w-md so outer cards never overlap) */}
        <div className="relative z-20 max-w-md lg:max-w-lg mx-auto text-center px-4">
          <h2 className="font-serif text-4xl sm:text-6xl lg:text-[64px] leading-[1.03] tracking-tight text-zinc-950 dark:text-zinc-50">
            One Load Envelope. Complete Composite Mastery.
          </h2>
          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 mt-5 leading-relaxed max-w-md mx-auto">
            Replace weeks of trial-and-error layup guessing with physics-verified inverse
            generation, live 3D inspection, and instant engineering reports.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/studio"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-zinc-950 dark:bg-zinc-100 text-zinc-50 dark:text-zinc-950 font-sans text-xs font-medium hover:bg-zinc-800 dark:hover:bg-white transition-all shadow-[0_4px_24px_rgba(217,119,6,0.25)]"
            >
              Launch 3D Design Studio
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/benchmarks"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-black/[0.12] dark:border-white/15 bg-white/80 dark:bg-zinc-950/75 backdrop-blur-md font-sans text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 hover:border-black/25 dark:hover:border-white/30 transition-all"
            >
              Explore Validation Benchmarks
            </Link>
          </div>
        </div>

        {/* Responsive Mobile Fallback Grid (< md) */}
        <div className="relative z-20 md:hidden grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-12 w-full max-w-xl">
          {RADIAL_CARDS.map((card) => (
            <div
              key={card.id}
              className="glass-panel rounded-xl p-3.5"
            >
              <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100">
                {card.title}
              </div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mt-0.5">
                {card.tag}
              </div>
              {card.preview}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
