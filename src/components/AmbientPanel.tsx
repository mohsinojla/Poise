"use client";

import { motion } from "framer-motion";
import type { SignalKind } from "@/lib/types";

// Green (healthy) → amber (needs attention). Colour is blended across all
// active focus-area intensities so a single edge strip communicates multiple
// signals simultaneously without overwhelming the user.

const GREEN = [16, 185, 129] as const; // emerald-500
const AMBER = [245, 158, 11] as const; // amber-500

function blendColor(intensity: number): string {
  const c = GREEN.map((from, i) =>
    Math.round(from + (AMBER[i] - from) * intensity),
  );
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Combine per-signal intensities into a single 0–1 display intensity. */
function blendIntensity(
  intensities: Partial<Record<SignalKind, number>>,
): number {
  const values = Object.values(intensities).filter((v): v is number => v !== undefined);
  if (values.length === 0) return 0;
  // Use the max rather than the mean: the most urgent signal wins.
  return Math.max(...values);
}

interface AmbientPanelProps {
  /** Per-signal 0–1 intensities from the fusion layer. */
  intensities: Partial<Record<SignalKind, number>>;
  shadow: boolean;
}

/**
 * M6 ambient feedback — calm, glanceable edge strips.
 *
 * HCI rules baked in: no popups, no sound, no live numbers. Colour/intensity
 * shifts gently over 600ms so nothing flickers. In Shadow mode the panel stays
 * neutral — cues are suppressed while the session is still recorded.
 */
export function AmbientPanel({ intensities, shadow }: AmbientPanelProps) {
  const combined = blendIntensity(intensities);
  const color = shadow ? "rgb(100, 116, 139)" : blendColor(combined);
  const opacity = shadow ? 0.1 : 0.2 + combined * 0.65;
  const width = shadow ? 5 : 6 + combined * 22;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-y-0 left-0 right-0 z-10">
      {(["left", "right"] as const).map((side) => (
        <motion.div
          key={side}
          className="absolute inset-y-0"
          style={{ [side]: 0 }}
          animate={{
            width,
            opacity,
            background: `linear-gradient(${side === "left" ? "90deg" : "270deg"}, ${color}, transparent)`,
          }}
          transition={{ duration: 0.6, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}
