"use client";

import Link from "next/link";
import { useState } from "react";
import { useMotionValueEvent, useScroll, useSpring, motion } from "framer-motion";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { PlyForgeMark } from "@/components/Navbar";

const SECTIONS = [
  { href: "#hero", label: "Hero" },
  { href: "#stack-grid", label: "Stack & Physics" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#overview-footer", label: "Next Steps" },
];

export function FloatingScrollDock() {
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    mass: 0.2,
  });
  const [pct, setPct] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    const rounded = Math.max(0, Math.min(100, Math.round(latest * 100)));
    setPct((prev) => (prev === rounded ? prev : rounded));
  });

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center">
      {menuOpen && (
        <div className="glass-panel mb-2.5 p-2 rounded-xl flex flex-wrap items-center justify-center gap-1 max-w-[90vw]">
          {SECTIONS.map((s) => (
            <a
              key={s.href}
              href={s.href}
              onClick={() => setMenuOpen(false)}
              className="px-2.5 py-1 rounded-md font-sans text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-zinc-900 transition-colors"
            >
              {s.label}
            </a>
          ))}
          <Link
            href="/architecture"
            onClick={() => setMenuOpen(false)}
            className="px-2.5 py-1 rounded-md font-sans text-xs font-medium text-amber-700 dark:text-orange-300 hover:bg-black/[0.04] dark:hover:bg-zinc-900 transition-colors"
          >
            Architecture ↗
          </Link>
        </div>
      )}

      <div className="glass-panel flex items-center gap-3 px-3.5 py-2 rounded-full">
        <a href="#hero" aria-label="Scroll to top" className="flex items-center gap-2 shrink-0">
          <PlyForgeMark size={18} />
        </a>

        <div className="flex items-center gap-2.5">
          <div className="w-24 sm:w-32 h-1 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <motion.div
              style={{ scaleX: smoothProgress, originX: 0 }}
              className="h-full w-full bg-amber-600 dark:bg-amber-500"
            />
          </div>
          <span className="font-mono text-[10px] text-zinc-700 dark:text-zinc-300 w-8 text-right tabular-nums">
            {pct}%
          </span>
        </div>

        <div className="h-3.5 w-px bg-black/10 dark:bg-white/10" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setMenuOpen((p) => !p)}
          aria-label="Toggle section jump menu"
          className="p-1 rounded-full text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
        >
          {menuOpen ? <X className="w-3.5 h-3.5" /> : <Menu className="w-3.5 h-3.5" />}
        </button>

        <Link
          href="/studio"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-950 dark:bg-zinc-100 text-zinc-50 dark:text-zinc-950 font-sans text-[11px] font-medium hover:bg-zinc-800 dark:hover:bg-white transition-colors shrink-0"
        >
          3D Studio
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
