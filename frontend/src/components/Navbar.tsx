"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, Moon, RefreshCw, Sun, X } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { useTheme } from "@/components/ThemeProvider";

const NAV_LINKS = [
  { href: "/", label: "Overview" },
  { href: "/architecture", label: "Architecture" },
  { href: "/studio", label: "3D Studio" },
  { href: "/benchmarks", label: "Benchmarks" },
  { href: "/about", label: "Methodology" },
];

export function PlyForgeMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="transition-transform duration-300 group-hover:scale-105 text-zinc-900 dark:text-zinc-100"
    >
      <path
        d="M12 2.5L21 7.2L12 11.9L3 7.2L12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        fill="rgba(217,119,6,0.18)"
      />
      <path
        d="M3 12L12 16.7L21 12"
        stroke="#d97706"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3 16.8L12 21.5L21 16.8"
        stroke="#71717a"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [progressActive, setProgressActive] = useState(false);
  const [backendStatus, setBackendStatus] = useState<"checking" | "connected" | "offline">(
    "checking"
  );

  const checkHealth = useCallback(async () => {
    setBackendStatus("checking");
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`${API_BASE_URL}/api/health`, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
      });
      setBackendStatus(res.ok ? "connected" : "offline");
    } catch {
      setBackendStatus("offline");
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, []);

  useEffect(() => {
    setProgressActive(true);
    const timer = window.setTimeout(() => setProgressActive(false), 280);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    void checkHealth();
    const interval = window.setInterval(() => {
      void checkHealth();
    }, 30000);

    const handleCustomSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ online?: boolean }>).detail;
      if (typeof detail?.online === "boolean") {
        setBackendStatus(detail.online ? "connected" : "offline");
      }
    };
    window.addEventListener("plyforge:backend-status", handleCustomSync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("plyforge:backend-status", handleCustomSync);
    };
  }, [checkHealth]);

  return (
    <header className="fixed top-0 left-0 right-0 z-50 glass-nav transition-colors duration-300">
      {/* Subtle Route Transition Progress Hairline */}
      <div className="absolute top-0 left-0 right-0 h-[1.5px] overflow-hidden pointer-events-none">
        <motion.div
          initial={false}
          animate={{
            scaleX: progressActive ? 1 : 0,
            opacity: progressActive ? 1 : 0,
          }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          style={{ originX: 0 }}
          className="h-full w-full bg-amber-600 dark:bg-amber-500"
        />
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Left: Brand Mark + Clean Sans-Serif Navigation */}
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <PlyForgeMark size={22} />
            <span className="font-sans font-semibold tracking-tight text-[15px] text-zinc-900 dark:text-zinc-100">
              PlyForge
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 font-sans text-[13px] font-medium tracking-tight"
          >
            {NAV_LINKS.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative py-1.5 transition-colors ${
                    active
                      ? "text-zinc-950 dark:text-zinc-100"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="navbar-active-indicator"
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute left-0 right-0 -bottom-[1px] h-[1.5px] bg-amber-600 dark:bg-amber-500"
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right: Backend Connection Status + Theme Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void checkHealth()}
            title="Click to check FastAPI solver connectivity"
            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[4px] border border-black/[0.09] dark:border-white/[0.08] bg-white/75 dark:bg-zinc-950/60 hover:border-black/20 dark:hover:border-white/[0.16] transition-colors font-sans text-[12px] text-zinc-700 dark:text-zinc-300"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                backendStatus === "connected"
                  ? "bg-emerald-600 dark:bg-emerald-400"
                  : backendStatus === "offline"
                    ? "bg-rose-600 dark:bg-rose-500"
                    : "bg-amber-600 dark:bg-amber-400 animate-pulse"
              }`}
            />
            <span>
              {backendStatus === "connected"
                ? "Connected"
                : backendStatus === "offline"
                  ? "Offline"
                  : "Checking"}
            </span>
            {backendStatus === "offline" && (
              <RefreshCw className="w-3 h-3 text-zinc-500" />
            )}
          </button>

          {/* Night / Light Mode Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to night mode"}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Night Mode"}
            className="w-8 h-8 rounded-[4px] border border-black/[0.09] dark:border-white/[0.08] bg-white/75 dark:bg-zinc-950/60 hover:border-black/20 dark:hover:border-white/[0.16] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={theme}
                initial={{ rotate: -90, scale: 0.7, opacity: 0 }}
                animate={{ rotate: 0, scale: 1, opacity: 1 }}
                exit={{ rotate: 90, scale: 0.7, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center justify-center"
              >
                {theme === "dark" ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.8} />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-zinc-800" strokeWidth={1.8} />
                )}
              </motion.span>
            </AnimatePresence>
          </button>

          <button
            type="button"
            aria-label="Toggle mobile menu"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-1.5 rounded-[4px] border border-black/10 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-black/[0.08] dark:border-white/[0.08] bg-[#F6F5F1]/95 dark:bg-zinc-950/95 backdrop-blur-xl px-4 py-3 space-y-1">
          {NAV_LINKS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`block px-3 py-2 rounded-[4px] font-sans text-sm font-medium transition-colors ${
                  active
                    ? "bg-white dark:bg-zinc-900/90 text-zinc-950 dark:text-zinc-100 border-l-2 border-amber-600 dark:border-amber-500"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
