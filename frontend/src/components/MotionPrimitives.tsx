"use client";

import { motion, type HTMLMotionProps } from "framer-motion";

export const EASE_AEROSPACE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface MotionStaggerProps extends HTMLMotionProps<"div"> {
  children: React.ReactNode;
  staggerDelay?: number;
  delayChildren?: number;
  viewportReveal?: boolean;
}

export function MotionStagger({
  children,
  staggerDelay = 0.095,
  delayChildren = 0.08,
  viewportReveal = false,
  className = "",
  ...rest
}: MotionStaggerProps) {
  return (
    <motion.div
      variants={{
        hidden: {},
        show: {
          transition: {
            staggerChildren: staggerDelay,
            delayChildren,
          },
        },
      }}
      initial="hidden"
      {...(viewportReveal
        ? { whileInView: "show", viewport: { once: true, amount: 0.12 } }
        : { animate: "show" })}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

interface MotionItemProps extends HTMLMotionProps<"div"> {
  children: React.ReactNode;
}

export function MotionItem({ children, className = "", ...rest }: MotionItemProps) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 18 },
        show: {
          opacity: 1,
          y: 0,
          transition: {
            duration: 0.52,
            ease: EASE_AEROSPACE,
          },
        },
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}
