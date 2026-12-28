"use client";

import { MotionItem, MotionStagger } from "@/components/MotionPrimitives";
import { ArchitectureDeck } from "@/components/landing/ArchitectureDeck";
import { FeatureBentoGrid } from "@/components/landing/FeatureBentoGrid";
import { UseCasesAndFaq } from "@/components/landing/UseCasesAndFaq";

export default function ArchitecturePage() {
  return (
    <div className="relative min-h-screen bg-transparent pt-24">
      <MotionStagger className="relative z-10">
        {/* Editorial Hero Header */}
        <MotionItem>
          <header className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10 border-b border-slate-900/10 dark:border-white/10">
            <h1 className="font-serif text-4xl sm:text-6xl lg:text-[68px] leading-[1.02] tracking-tight text-slate-950 dark:text-zinc-50 max-w-4xl">
              Inverse Generative Design for any load envelope
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 mt-4 max-w-2xl leading-relaxed">
              Explore how PlyForge combines exact Classical Lamination Theory, a trigonometric
              PyTorch MLP surrogate, and NSGA-II multi-objective search to synthesize warp-free
              aerospace composite architectures.
            </p>
          </header>
        </MotionItem>

        {/* 1. Interactive 3-Step Hybrid Physics + AI Architecture Deck */}
        <MotionItem>
          <ArchitectureDeck />
        </MotionItem>

        {/* 2. Atmospheric Validation / Team Statement */}
        <MotionItem>
          <section className="relative py-20 sm:py-28 border-t border-slate-900/10 dark:border-white/10 overflow-hidden">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
              <h2 className="font-serif text-4xl sm:text-6xl text-slate-950 dark:text-zinc-50 tracking-tight mb-10">
                Turning a billion-way search into a verified blueprint
              </h2>

              <div className="glass-panel rounded-md p-8 sm:p-12 text-left">
                <p className="font-sans text-lg sm:text-2xl font-light text-slate-800 dark:text-zinc-200 leading-relaxed mb-10">
                  &ldquo;Traditional forward ML scores a single guessed layup and gives zero design
                  guidance. Our hybrid CLT + PyTorch MLP + NSGA-II engine inverts the
                  workflow&mdash;taking your multi-directional load envelope and synthesizing a
                  lightweight, warp-free, Tsai-Wu verified 3D composite architecture in real
                  time.&rdquo;
                </p>
                <div className="pt-6 border-t border-slate-900/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-[4px] bg-amber-500/15 border border-amber-600/30 dark:border-amber-500/30 flex items-center justify-center">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M12 2L21 7L12 12L3 7L12 2Z" stroke="#d97706" strokeWidth="1.6" />
                        <path d="M3 12L12 17L21 12" stroke="#64748b" strokeWidth="1.6" />
                      </svg>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-950 dark:text-zinc-100">
                        RV College of Engineering
                      </div>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        Theme 2: Smart &amp; AI Materials
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-xs text-slate-600 dark:text-zinc-300">
                    Sachin Philip &middot; Shashank Reddy S &middot; D Kartikeya &middot; Harshith CP
                  </div>
                </div>
              </div>
            </div>
          </section>
        </MotionItem>

        {/* 3. Asymmetric Feature Bento Grid */}
        <MotionItem>
          <FeatureBentoGrid />
        </MotionItem>

        {/* 4. Use Cases Visual Accordion, Technical FAQ & Footer CTA */}
        <MotionItem>
          <UseCasesAndFaq />
        </MotionItem>
      </MotionStagger>
    </div>
  );
}
