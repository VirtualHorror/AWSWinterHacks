import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

interface BackgroundBeamsProps {
  /** Monotonic counter incremented on actual ledger state transitions */
  traceKey: number;
  /** Semantic Koto signal hex (#FF6200, #6EE750, #FF4D8B, #0578FF) */
  accentColor?: string;
  className?: string;
}

/**
 * Bounded Aceternity BackgroundBeams: single 480ms one-shot trace on an actual
 * ledger event. Zero continuous ambient loops; settles cleanly when reduced motion is preferred.
 */
export const BackgroundBeams = React.memo(
  ({ traceKey, accentColor = "#FF6200", className }: BackgroundBeamsProps) => {
    const prefersReduced = useReducedMotion();
    if (traceKey <= 0) {
      return null;
    }

    const tracePaths = [
      "M 24 44 C 240 44, 420 12, 680 12 C 920 12, 1120 44, 1340 44",
      "M 24 52 C 260 52, 460 24, 680 24 C 900 24, 1100 52, 1340 52",
      "M 24 60 C 280 60, 480 36, 680 36 C 880 36, 1080 60, 1340 60",
    ];

    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 overflow-hidden",
          className,
        )}
      >
        <svg
          className="h-full w-full"
          viewBox="0 0 1364 80"
          preserveAspectRatio="none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {tracePaths.map((d, idx) => (
            <motion.path
              key={`${traceKey}-${idx}`}
              d={d}
              stroke={accentColor}
              strokeWidth={idx === 1 ? 1.5 : 1}
              strokeLinecap="round"
              initial={
                prefersReduced
                  ? { pathLength: 1, opacity: 0.2 }
                  : { pathLength: 0, opacity: 0.85 }
              }
              animate={
                prefersReduced
                  ? { pathLength: 1, opacity: 0.16 }
                  : { pathLength: 1, opacity: [0.85, 0.55, 0.14] }
              }
              transition={{
                duration: prefersReduced ? 0 : 0.48,
                ease: [0.16, 1, 0.3, 1],
                delay: prefersReduced ? 0 : idx * 0.04,
              }}
            />
          ))}
        </svg>
      </div>
    );
  },
);

BackgroundBeams.displayName = "BackgroundBeams";
