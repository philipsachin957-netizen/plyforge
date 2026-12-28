"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { AperturePreloader } from "@/components/landing/AperturePreloader";
import { FlippingStackGrid } from "@/components/landing/FlippingStackGrid";
import { RadialCapabilitiesShowcase } from "@/components/landing/RadialCapabilitiesShowcase";
import { FloatingScrollDock } from "@/components/landing/FloatingScrollDock";
import { PlyForgeMark } from "@/components/Navbar";

const HeroLaminateCanvas = dynamic(
  () => import("@/components/three/HeroLaminateCanvas").then((m) => m.HeroLaminateCanvas),
  { ssr: false }
);

const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789°±";
const HEADLINE_LINES = ["Kill Guesswork.", "Own Your Layup."];

export default function HomePage() {
  const [headlineLines, setHeadlineLines] = useState<string[]>(HEADLINE_LINES);

  const runScramble = useCallback(() => {
    let frame = 0;
    const total = 22;
    const interval = window.setInterval(() => {
      frame++;
      setHeadlineLines(
        HEADLINE_LINES.map((line) =>
          line
            .split("")
            .map((ch, idx) => {
              if (ch === " " || ch === ".") return ch;
              if (frame / total > idx / line.length) return ch;
              return SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
            })
            .join("")
        )
      );
      if (frame >= total) {
        window.clearInterval(interval);
        setHeadlineLines(HEADLINE_LINES);
      }
    }, 28);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && sessionStorage.getItem("plyforge_preloaded")) {
      runScramble();
    }
  }, [runScramble]);

  return (
    <>
      <AperturePreloader onComplete={runScramble} />

      {/* 1. HERO SECTION (100vh Interactive 3D WebGL Scene) */}
      <section
        id="hero"
        className="relative w-full min-h-screen flex flex-col justify-between overflow-hidden pt-16"
      >
        <HeroLaminateCanvas />

        {/* Subtle Vignette for Editorial Legibility */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#F6F5F1] via-[#F6F5F1]/15 to-[#F6F5F1]/35 dark:from-obsidian dark:via-obsidian/20 dark:to-obsidian/45 pointer-events-none transition-colors duration-300" />

        {/* Floating Angle Telemetry HUD */}
        <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-10 flex justify-between items-start pointer-events-none">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-full bg-white/75 dark:bg-zinc-950/65 border border-black/[0.09] dark:border-white/10 backdrop-blur-md">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-pulse" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-700 dark:text-zinc-300">
              RV College of Engineering &bull; Theme 2: Smart &amp; AI Materials
            </span>
          </div>
          <div className="hidden md:flex items-center gap-3 font-mono text-[10px] text-zinc-600 dark:text-zinc-400 bg-white/75 dark:bg-zinc-950/60 border border-black/[0.09] dark:border-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-full">
            <span className="text-cyan-700 dark:text-cyan-400">0&deg;</span>
            <span className="text-zinc-400 dark:text-zinc-600">/</span>
            <span className="text-amber-700 dark:text-orange-400">+45&deg;</span>
            <span className="text-zinc-400 dark:text-zinc-600">/</span>
            <span className="text-rose-700 dark:text-rose-400">-45&deg;</span>
            <span className="text-zinc-400 dark:text-zinc-600">/</span>
            <span className="text-emerald-700 dark:text-emerald-400">90&deg;</span>
            <span className="text-zinc-700 dark:text-zinc-400 ml-1">SYMMETRIC [B]=0</span>
          </div>
        </div>

        {/* Bottom Split Overlay */}
        <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-8 mt-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end pb-10 border-b border-black/[0.09] dark:border-white/10">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2.5 px-2.5 py-1 rounded-[4px] bg-white/80 dark:bg-zinc-900/80 border border-black/[0.09] dark:border-white/10 backdrop-blur-md mb-5">
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:bg-orange-500/20 dark:text-orange-400 font-mono text-[10px] font-semibold uppercase tracking-wider">
                  PLYFORGE
                </span>
                <span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium">
                  Inverse Generative Composite Engine
                </span>
              </div>
              <h1 className="font-serif text-5xl sm:text-7xl lg:text-[84px] leading-[0.96] tracking-tight text-zinc-950 dark:text-zinc-50">
                {headlineLines[0]}
                <br />
                {headlineLines[1]}
              </h1>
            </div>

            <div className="lg:col-span-5 lg:pl-8 flex flex-col items-start gap-4">
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[4px] bg-zinc-950 dark:bg-zinc-100 text-zinc-50 dark:text-zinc-950 font-sans text-xs font-medium hover:bg-zinc-800 dark:hover:bg-white transition-all shadow-[0_4px_24px_rgba(217,119,6,0.2)]"
              >
                Launch 3D Studio
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <p className="text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-md">
                Input your target multi-axial load envelope (
                <span className="font-mono text-zinc-950 dark:text-zinc-100">Nx, Ny, Nxy</span>).
                Synthesize a physics-verified, warp-free 3D stacking blueprint in milliseconds.
              </p>
            </div>
          </div>

          {/* Bottom Powered By Bar */}
          <div className="pt-5 flex flex-wrap items-center justify-between gap-4 text-zinc-600 dark:text-zinc-400">
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-500 dark:text-zinc-400">
              Powered By
            </span>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2 font-mono text-xs tracking-wide text-zinc-600 dark:text-zinc-400">
              <span className="hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors">
                Classical Lamination Theory
              </span>
              <span className="hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors">
                Tsai-Wu Criterion
              </span>
              <span className="hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors">
                PyTorch MLP
              </span>
              <span className="hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors">
                NSGA-II
              </span>
              <span className="hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors">
                T300/5208 Carbon
              </span>
              <span className="hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors">
                E-Glass/Epoxy
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. STAGGERED 3D WAVE-FLIPPING STACK & PHYSICS GRID */}
      <FlippingStackGrid />

      {/* 3. STICKY SCROLL-DRIVEN RADIAL CAPABILITIES BURST */}
      <RadialCapabilitiesShowcase />

      {/* 4. SLEEK COMPACT THERMAL-HORIZON FOOTER CTA */}
      <footer
        id="overview-footer"
        className="relative py-20 pb-28 footer-horizon border-t border-black/[0.09] dark:border-white/[0.08] overflow-hidden"
      >
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 pb-12 border-b border-black/[0.09] dark:border-white/10">
            <div>
              <h2 className="font-serif text-3xl sm:text-5xl text-zinc-950 dark:text-zinc-50 tracking-tight">
                Inspect the hybrid solver or synthesize a layup.
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/architecture"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[4px] border border-black/[0.12] dark:border-white/15 bg-white/80 dark:bg-zinc-950/75 backdrop-blur-md text-zinc-900 dark:text-zinc-100 font-sans text-xs font-medium hover:border-black/25 dark:hover:border-white/35 transition-all"
              >
                Explore System Architecture
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[4px] bg-zinc-950 dark:bg-zinc-100 text-zinc-50 dark:text-zinc-950 font-sans text-xs font-medium hover:bg-zinc-800 dark:hover:bg-white transition-all shadow-[0_4px_24px_rgba(217,119,6,0.22)]"
              >
                Launch 3D Design Studio
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <PlyForgeMark size={18} />
              <span className="font-sans font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                PlyForge
              </span>
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center">
              RV College of Engineering &bull; Theme 2: Smart &amp; AI Materials
            </div>
            <div className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              Deb et al. 2002 &bull; Jones 1999 &bull; Tsai &amp; Wu 1971
            </div>
          </div>
        </div>
      </footer>

      {/* FLOATING BOTTOM SCROLL-PROGRESS DOCK */}
      <FloatingScrollDock />
    </>
  );
}
