import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: ["var(--font-instrument-serif)", "Georgia", "serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "monospace"],
      },
      colors: {
        obsidian: "#09090b",
        charcoal: "#111114",
        panel: "#141418",
        amberGlow: "#f97316",
        coralGlow: "#fb7185",
        cyanGlow: "#06b6d4",
        emeraldGlow: "#10b981",
      },
    },
  },
  plugins: [],
};

export default config;
