"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";

export type ThemeMode = "dark" | "light";

const ROUTE_ORDER = ["/", "/architecture", "/studio", "/benchmarks", "/about"];

function getRouteIndex(path: string | null): number {
  if (!path) return 0;
  const exact = ROUTE_ORDER.indexOf(path);
  if (exact >= 0) return exact;
  const prefix = ROUTE_ORDER.findIndex((r) => r !== "/" && path.startsWith(r));
  return prefix >= 0 ? prefix : 0;
}

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  navDirection: 1 | -1;
  isStudioOptimizing: boolean;
  setIsStudioOptimizing: (val: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  setTheme: () => {},
  toggleTheme: () => {},
  navDirection: 1,
  isStudioOptimizing: false,
  setIsStudioOptimizing: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [isStudioOptimizing, setIsStudioOptimizing] = useState(false);

  const lastPathRef = useRef<string | null>(pathname);
  const directionRef = useRef<1 | -1>(1);

  if (pathname !== lastPathRef.current) {
    const prevIdx = getRouteIndex(lastPathRef.current);
    const nextIdx = getRouteIndex(pathname);
    directionRef.current = nextIdx >= prevIdx ? 1 : -1;
    lastPathRef.current = pathname;
  }

  const applyThemeDom = useCallback((next: ThemeMode) => {
    const root = document.documentElement;
    if (next === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    root.style.colorScheme = next;
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("plyforge-theme");
      const initial: ThemeMode = stored === "light" ? "light" : "dark";
      setThemeState(initial);
      applyThemeDom(initial);
    } catch {
      applyThemeDom("dark");
    }
  }, [applyThemeDom]);

  const setTheme = useCallback(
    (next: ThemeMode) => {
      setThemeState(next);
      applyThemeDom(next);
      try {
        window.localStorage.setItem("plyforge-theme", next);
      } catch {
        // Ignore storage errors in restricted environments
      }
    },
    [applyThemeDom]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      navDirection: directionRef.current,
      isStudioOptimizing,
      setIsStudioOptimizing,
    }),
    [theme, setTheme, toggleTheme, isStudioOptimizing]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
