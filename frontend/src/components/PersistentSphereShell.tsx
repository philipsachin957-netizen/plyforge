"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useTheme } from "@/components/ThemeProvider";

const TensorSphereBg = dynamic(
  () => import("@/components/three/TensorSphereBg").then((m) => m.TensorSphereBg),
  { ssr: false }
);

export function PersistentSphereShell() {
  const pathname = usePathname();
  const { isStudioOptimizing } = useTheme();

  if (!pathname || pathname === "/") {
    return null;
  }

  return <TensorSphereBg isOptimizing={pathname.startsWith("/studio") && isStudioOptimizing} />;
}
