"use client";

import { useTheme } from "@/components/ThemeProvider";

export function AtmosphericBackdrop() {
  const { theme } = useTheme();
  const isLight = theme === "light";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#F6F5F1] dark:bg-[#09090b] transition-colors duration-300"
    >
      {/* Top-edge warm thermal-sunset horizon glow matching hero shader DNA */}
      <div
        className="absolute inset-x-0 top-0 h-[560px]"
        style={{
          background: isLight
            ? "radial-gradient(ellipse 68% 46% at 50% -6%, rgba(217, 119, 6, 0.16) 0%, rgba(225, 29, 72, 0.06) 34%, rgba(14, 165, 233, 0.07) 58%, rgba(246, 245, 241, 0) 82%)"
            : "radial-gradient(ellipse 68% 46% at 50% -6%, rgba(249, 115, 22, 0.24) 0%, rgba(251, 113, 133, 0.14) 32%, rgba(14, 58, 96, 0.28) 58%, rgba(9, 9, 11, 0) 82%), radial-gradient(ellipse 46% 32% at 20% 8%, rgba(6, 182, 212, 0.12) 0%, transparent 70%)",
        }}
      />

      {/* Ultra-subtle aerospace coordinate hairline grid masked softly */}
      <div
        className="absolute inset-0 opacity-[0.22]"
        style={{
          backgroundImage: isLight
            ? "linear-gradient(to right, rgba(17, 17, 20, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(17, 17, 20, 0.06) 1px, transparent 1px)"
            : "linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage:
            "radial-gradient(ellipse 85% 60% at 50% 0%, #000 15%, transparent 78%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 85% 60% at 50% 0%, #000 15%, transparent 78%)",
        }}
      />

      {/* Subtle vignette framing */}
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? "radial-gradient(circle at 50% 45%, transparent 55%, rgba(230, 226, 216, 0.48) 100%)"
            : "radial-gradient(circle at 50% 45%, transparent 55%, rgba(0, 0, 0, 0.55) 100%)",
        }}
      />
    </div>
  );
}
