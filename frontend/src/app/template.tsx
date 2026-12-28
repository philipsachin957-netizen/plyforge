"use client";

import { motion } from "framer-motion";
import { usePathname } from "next/navigation";
import { useTheme } from "@/components/ThemeProvider";

export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { navDirection } = useTheme();

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, x: navDirection * 28 }}
      animate={{
        opacity: 1,
        x: 0,
        transitionEnd: { transform: "none" },
      }}
      transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
      style={{ willChange: "transform, opacity" }}
    >
      {children}
    </motion.div>
  );
}
