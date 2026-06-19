"use client";

import { useEffect, useRef, useState } from "react";
import type { SignalEvent, SignalKind } from "@/lib/types";
import { ema, rawIntensity } from "./fuse";

const TICK_MS = 200; // recompute fused state ~5x/second

interface UseFusionOptions {
  /** Single source of truth for recorded events (owned by the metrics recorder). */
  getEvents: () => SignalEvent[];
  /** Session-relative elapsed milliseconds. */
  getElapsedMs: () => number;
  /** Only these signals are surfaced live (progressive disclosure cap is in the UI). */
  focusAreas: SignalKind[];
  running: boolean;
}

/**
 * useFusion — subscribes to the recorded event log on a fixed tick and produces
 * smoothed 0–1 intensities for the focus signals. The ambient panel renders these.
 */
export function useFusion({
  getEvents,
  getElapsedMs,
  focusAreas,
  running,
}: UseFusionOptions): { intensities: Partial<Record<SignalKind, number>> } {
  const smoothedRef = useRef<Partial<Record<SignalKind, number>>>({});
  const [intensities, setIntensities] = useState<
    Partial<Record<SignalKind, number>>
  >({});

  // Recompute only while running so a finished/idle session stays calm.
  useEffect(() => {
    if (!running) return;
    // Fresh session: clear smoothing; the first tick repopulates intensities.
    smoothedRef.current = {};

    const id = window.setInterval(() => {
      const now = getElapsedMs();
      const events = getEvents();
      const next: Partial<Record<SignalKind, number>> = {};
      for (const sig of focusAreas) {
        const prev = smoothedRef.current[sig] ?? 0;
        const smoothed = ema(prev, rawIntensity(sig, events, now));
        smoothedRef.current[sig] = smoothed;
        next[sig] = smoothed;
      }
      setIntensities(next);
    }, TICK_MS);

    return () => window.clearInterval(id);
    // getEvents/getElapsedMs are stable refs from the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, focusAreas.join(",")]);

  return { intensities };
}
