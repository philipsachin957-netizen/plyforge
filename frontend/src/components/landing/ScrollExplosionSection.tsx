"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const StoryExplosionCanvas = dynamic(
  () => import("@/components/three/StoryExplosionCanvas").then((m) => m.StoryExplosionCanvas),
  { ssr: false }
);

export function ScrollExplosionSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const progressRef = useRef(0);
  const [pillVisible, setPillVisible] = useState(false);
  const [emblemOpacity, setEmblemOpacity] = useState(0);
  const [kineticSecondary, setKineticSecondary] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const sec = sectionRef.current;
      if (!sec) return;
      const rect = sec.getBoundingClientRect();
      const scrollable = sec.offsetHeight - window.innerHeight;
      const p = Math.max(0, Math.min(1, -rect.top / Math.max(1, scrollable)));
      progressRef.current = p;

      setPillVisible(p > 0.36 && p < 0.64);
      if (p >= 0.58) {
        setEmblemOpacity(Math.min(1, (p - 0.58) / 0.14));
        setKineticSecondary(p > 0.8);
      } else {
        setEmblemOpacity(0);
        setKineticSecondary(false);
      }
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <section
      id="scroll-story"
      ref={sectionRef}
      className="relative w-full h-[200vh] bg-obsidian"
    >
      <div className="sticky top-0 w-full h-screen overflow-hidden flex items-center justify-center bg-obsidian">
        {/* Seamless Atmospheric Blend matching Hero Thermal-Horizon Palette */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 68% 52% at 50% 48%, rgba(14, 58, 96, 0.55) 0%, rgba(249, 115, 22, 0.14) 38%, rgba(251, 113, 133, 0.08) 58%, rgba(9, 9, 11, 0) 78%), linear-gradient(180deg, #09090b 0%, rgba(9, 9, 11, 0.25) 18%, rgba(9, 9, 11, 0.25) 82%, #09090b 100%)",
          }}
        />

        {/* Phase 1: 3D Exploding 8-Ply Canvas */}
        <StoryExplosionCanvas progressRef={progressRef} />

        {/* Phase 1 Frosted Status Pill */}
        <div
          className={`relative z-20 mt-72 px-5 py-2 rounded-full bg-zinc-950/80 border border-white/15 backdrop-blur-xl shadow-2xl transition-all duration-300 ${
            pillVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
        >
          <div className="flex items-center gap-2.5 font-mono text-xs tracking-wider text-zinc-100">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            TSAI-WU VERIFIED &lt; 1.0 &bull; [B] = 0
          </div>
        </div>

        {/* Phase 2: Dark Wireframe & Iridescent Prism Emblem Transition */}
        <div
          style={{ opacity: emblemOpacity }}
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#09090b] pointer-events-none transition-opacity duration-300"
        >
          <svg
            className="absolute inset-0 w-full h-full opacity-20"
            viewBox="0 0 1440 900"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <g stroke="#3f3f46" strokeWidth="0.75" fill="none">
              <line x1="0" y1="0" x2="720" y2="450" />
              <line x1="1440" y1="0" x2="720" y2="450" />
              <line x1="0" y1="900" x2="720" y2="450" />
              <line x1="1440" y1="900" x2="720" y2="450" />
              <polygon points="720,120 1120,450 720,780 320,450" strokeOpacity="0.4" />
            </g>
          </svg>

          <div className="relative z-10 flex flex-col items-center px-6 text-center">
            <div className="relative mb-10">
              <div className="absolute -inset-8 rounded-full bg-gradient-to-tr from-cyan-500/25 via-orange-500/20 to-rose-500/25 blur-2xl animate-subtle-pulse" />
              <svg width="136" height="136" viewBox="0 0 136 136" fill="none" className="relative">
                <defs>
                  <linearGradient
                    id="plyforgePrismFill"
                    x1="0"
                    y1="0"
                    x2="136"
                    y2="136"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#06b6d4" />
                    <stop offset="48%" stopColor="#f97316" />
                    <stop offset="100%" stopColor="#fb7185" />
                  </linearGradient>
                </defs>
                <path
                  d="M68 10L120 40V96L68 126L16 96V40L68 10Z"
                  fill="url(#plyforgePrismFill)"
                  fillOpacity="0.16"
                  stroke="url(#plyforgePrismFill)"
                  strokeWidth="2"
                />
                <path
                  d="M68 28L104 49L68 70L32 49L68 28Z"
                  fill="url(#plyforgePrismFill)"
                  fillOpacity="0.35"
                  stroke="#f4f4f5"
                  strokeWidth="1.2"
                />
                <path d="M32 64L68 85L104 64" stroke="#06b6d4" strokeWidth="2" strokeLinecap="round" />
                <path d="M32 79L68 100L104 79" stroke="#f97316" strokeWidth="2" strokeLinecap="round" />
                <path d="M32 94L68 115L104 94" stroke="#fb7185" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <p className="font-serif text-3xl sm:text-5xl text-zinc-100 max-w-2xl leading-tight transition-opacity duration-300">
              {kineticSecondary
                ? "Forward prediction is just the beginning."
                : "We\u2019re building the inverse generative engine for aerospace composites."}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
