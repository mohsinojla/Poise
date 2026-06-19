import type { SignalEvent, SignalKind } from "@/lib/types";
import { PACE_MAX_WPM, PACE_MIN_WPM } from "@/lib/types";

// Pure fusion math — no React, easy to unit-test later.
//
// Raw signals are noisy; piping them straight to the UI causes flickering chaos.
// Fusion smooths (EMA), windows (rolling rate), and the hook layer debounces and
// filters to the user's chosen focus areas.

export const FILLER_WINDOW_MS = 20_000;
/** Fillers-per-minute that maps to full amber intensity. */
export const FILLER_FPM_AMBER = 8;
/** EMA smoothing factor for the per-tick intensity (lower = calmer). */
export const EMA_ALPHA = 0.25;

/** Volume/pitch window for rolling average. */
export const AUDIO_WINDOW_MS = 8_000;

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export function ema(prev: number, next: number, alpha = EMA_ALPHA): number {
  return prev + alpha * (next - prev);
}

/** Fillers per minute over the trailing window, given session-relative now. */
export function fillerRatePerMin(
  events: SignalEvent[],
  nowMs: number,
  windowMs = FILLER_WINDOW_MS,
): number {
  const since = nowMs - windowMs;
  const recent = events.filter((e) => e.signal === "filler" && e.t_ms >= since);
  const windowSec = Math.min(windowMs, Math.max(nowMs, 1)) / 1000;
  return (recent.length / windowSec) * 60;
}

/** Latest value for a signal within the rolling window (pace, volume, pitch). */
export function latestValue(
  signal: SignalKind,
  events: SignalEvent[],
  nowMs: number,
  windowMs = AUDIO_WINDOW_MS,
): number | null {
  const since = nowMs - windowMs;
  const recent = events
    .filter((e) => e.signal === signal && e.t_ms >= since)
    .sort((a, b) => b.t_ms - a.t_ms);
  return recent.length > 0 ? recent[0].value : null;
}

/** Rolling average of a signal's value over the window. */
export function rollingAverage(
  signal: SignalKind,
  events: SignalEvent[],
  nowMs: number,
  windowMs = AUDIO_WINDOW_MS,
): number | null {
  const since = nowMs - windowMs;
  const recent = events.filter((e) => e.signal === signal && e.t_ms >= since);
  if (recent.length === 0) return null;
  return recent.reduce((s, e) => s + e.value, 0) / recent.length;
}

/**
 * Raw 0–1 intensity for a signal (pre-EMA smoothing at the hook level).
 * 0 = healthy / green; 1 = needs attention / amber. Extend per signal as
 * modules land — the hook layer picks this up automatically.
 */
export function rawIntensity(
  signal: SignalKind,
  events: SignalEvent[],
  nowMs: number,
): number {
  switch (signal) {
    case "filler":
      return clamp01(fillerRatePerMin(events, nowMs) / FILLER_FPM_AMBER);

    case "pace": {
      // Intensity = how far outside the healthy band (110–150 WPM).
      // Within band → 0; at the band edge → 0; well outside → 1.
      const wpm = latestValue("pace", events, nowMs);
      if (wpm === null) return 0;
      const below = Math.max(0, PACE_MIN_WPM - wpm); // too slow
      const above = Math.max(0, wpm - PACE_MAX_WPM); // too fast
      const deviation = Math.max(below, above);
      return clamp01(deviation / 60); // 60 WPM off = full amber
    }

    case "volume": {
      // Low volume (trailing-off) or very high volume both warrant a cue.
      const rms = latestValue("volume", events, nowMs);
      if (rms === null) return 0;
      // rms in [0,1]; healthy is roughly 0.05–0.5; below 0.03 = too quiet.
      const tooQuiet = Math.max(0, 0.04 - rms) / 0.04;
      return clamp01(tooQuiet);
    }

    case "pitch": {
      // Monotone = low pitch variance over the window. Value is normalised variance.
      const avg = rollingAverage("pitch", events, nowMs);
      if (avg === null) return 0;
      // avg here is the smoothed variance stored by the audio module.
      // Low variance (monotone) = high intensity for the "variety" cue.
      return clamp01(1 - avg / 0.3); // variance > 0.3 = lively, 0 = flat
    }

    case "eyeContact": {
      // value = 1 if looking away, 0 if on-camera. Latest reading.
      const v = latestValue("eyeContact", events, nowMs, 4_000);
      return v !== null ? clamp01(v) : 0;
    }

    case "posture": {
      // value = 0–1 posture degradation score from MediaPipe.
      const v = latestValue("posture", events, nowMs, 4_000);
      return v !== null ? clamp01(v) : 0;
    }

    default:
      return 0;
  }
}
