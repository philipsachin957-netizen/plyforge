import type { Metadata } from "next";
import { Instrument_Serif, Inter, JetBrains_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { PersistentSphereShell } from "@/components/PersistentSphereShell";
import { ThemeProvider } from "@/components/ThemeProvider";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PlyForge — Inverse Generative Composite Optimization Platform",
  description:
    "AI-based composite laminate inverse generative design combining Classical Lamination Theory, PyTorch MLP surrogate inference, and NSGA-II optimization.",
};

const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = window.localStorage.getItem("plyforge-theme");
    var isLight = stored === "light";
    var root = document.documentElement;
    if (isLight) {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
    } else {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark ${instrumentSerif.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-[#F6F5F1] dark:bg-[#09090B] font-sans text-slate-900 dark:text-zinc-100 selection:bg-amber-500/25 selection:text-amber-900 dark:selection:bg-orange-500/30 dark:selection:text-orange-200 transition-colors duration-300">
        <ThemeProvider>
          <PersistentSphereShell />
          <Navbar />
          <main className="relative z-10 overflow-x-clip">{children}</main>
        </ThemeProvider>
      </body>
    </html>
  );
}
