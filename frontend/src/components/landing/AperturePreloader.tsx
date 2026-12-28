"use client";

import { useEffect, useState } from "react";

export function AperturePreloader({ onComplete }: { onComplete?: () => void }) {
  const [pct, setPct] = useState(0);
  const [phase, setPhase] = useState<"loading" | "expand" | "done">("loading");

  useEffect(() => {
    // Only run full aperture sequence once per browser session
    if (typeof window !== "undefined" && sessionStorage.getItem("plyforge_preloaded")) {
      setPhase("done");
      onComplete?.();
      return;
    }

    let current = 0;
    const timer = window.setInterval(() => {
      current += Math.floor(Math.random() * 12) + 8;
      if (current >= 100) {
        current = 100;
        setPct(100);
        window.clearInterval(timer);
        window.setTimeout(() => {
          setPhase("expand");
          window.setTimeout(() => {
            setPhase("done");
            if (typeof window !== "undefined") {
              sessionStorage.setItem("plyforge_preloaded", "1");
            }
            onComplete?.();
          }, 360);
        }, 150);
      } else {
        setPct(current);
      }
    }, 34);

    return () => window.clearInterval(timer);
  }, [onComplete]);

  if (phase === "done") return null;

  return (
    <div
      aria-hidden="true"
      className={`preloader-overlay ${phase === "expand" ? "expand" : ""}`}
    >
      {/* Perspective Wireframe Lines */}
      <svg
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
      >
        <g stroke="#52525b" strokeWidth="0.75" fill="none">
          <line x1="0" y1="0" x2="720" y2="450" />
          <line x1="1440" y1="0" x2="720" y2="450" />
          <line x1="0" y1="900" x2="720" y2="450" />
          <line x1="1440" y1="900" x2="720" y2="450" />
          <line x1="720" y1="0" x2="720" y2="900" strokeOpacity="0.35" />
          <line x1="0" y1="450" x2="1440" y2="450" strokeOpacity="0.35" />
          <rect x="240" y="150" width="960" height="600" strokeOpacity="0.2" />
          <rect x="460" y="290" width="520" height="320" strokeOpacity="0.25" />
        </g>
      </svg>

      {/* Centered Geometric Prism Crest */}
      <div className="preloader-crest relative flex flex-col items-center justify-center">
        <svg
          width="140"
          height="140"
          viewBox="0 0 140 140"
          fill="none"
          className="drop-shadow-[0_4px_24px_rgba(249,115,22,0.28)]"
        >
          <defs>
            <linearGradient
              id="plyforgeCrestGrad"
              x1="0"
              y1="0"
              x2="140"
              y2="140"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="50%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
          <polygon
            points="70,12 122,42 122,98 70,128 18,98 18,42"
            stroke="url(#plyforgeCrestGrad)"
            strokeWidth="1.5"
            fill="rgba(17,17,20,0.85)"
          />
          <polygon
            points="70,28 108,50 108,90 70,112 32,90 32,50"
            stroke="#71717a"
            strokeWidth="1"
            fill="none"
          />
          <path
            d="M44 64 L70 49 L96 64 L70 79 Z"
            stroke="#f4f4f5"
            strokeWidth="1.2"
            fill="rgba(249,115,22,0.12)"
          />
          <path d="M44 74 L70 89 L96 74" stroke="#06b6d4" strokeWidth="1.2" fill="none" />
          <path d="M44 83 L70 98 L96 83" stroke="#fb7185" strokeWidth="1.2" fill="none" />
        </svg>

        <div className="mt-8 flex flex-col items-center gap-1.5">
          <span className="font-mono text-2xl tracking-widest text-zinc-200 tabular-nums">
            {pct}%
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.28em] text-zinc-400">
            Initializing CLT + NSGA-II Engine
          </span>
        </div>
      </div>
    </div>
  );
}
