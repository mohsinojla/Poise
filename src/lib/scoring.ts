import type { SignalEvent } from "./types";
import { PACE_MAX_WPM, PACE_MIN_WPM } from "./types";

export function fillerCount(events: SignalEvent[]): number {
  return events.filter((e) => e.signal === "filler").length;
}

export function fillersPerMinute(events: SignalEvent[], durationMs: number): number {
  const minutes = durationMs / 60_000;
  return minutes > 0 ? fillerCount(events) / minutes : 0;
}

/** 0–100. ~7 fillers/min costs ~50 pts. */
export function fillerScore(events: SignalEvent[], durationMs: number): number {
  const fpm = fillersPerMinute(events, durationMs);
  return Math.round(Math.max(0, Math.min(100, 100 - fpm * 7)));
}

export function averageWpm(events: SignalEvent[]): number | null {
  const paceEvents = events.filter((e) => e.signal === "pace");
  if (paceEvents.length === 0) return null;
  return paceEvents.reduce((s, e) => s + e.value, 0) / paceEvents.length;
}

/** 0–100 pace score: full marks within 110–150 WPM band. */
export function paceScore(events: SignalEvent[]): number {
  const avg = averageWpm(events);
  if (avg === null) return 100;
  if (avg >= PACE_MIN_WPM && avg <= PACE_MAX_WPM) return 100;
  const deviation = avg < PACE_MIN_WPM ? PACE_MIN_WPM - avg : avg - PACE_MAX_WPM;
  return Math.round(Math.max(0, 100 - deviation * 1.2));
}

/** 0–100 vocal variety score based on pitch variance. */
export function pitchScore(events: SignalEvent[]): number {
  const pitchEvents = events.filter((e) => e.signal === "pitch");
  if (pitchEvents.length < 3) return 100;
  const avg = pitchEvents.reduce((s, e) => s + e.value, 0) / pitchEvents.length;
  return Math.round(Math.min(100, avg * 100));
}

/** 0–100 volume consistency score. Lenient: only heavy inconsistency penalises. */
export function volumeScore(events: SignalEvent[]): number {
  const vEvents = events.filter((e) => e.signal === "volume");
  if (vEvents.length < 5) return 100;
  const values = vEvents.map((e) => e.value).filter((v) => v > 0);
  if (values.length < 5) return 100;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  if (mean <= 0) return 100;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  const cv = Math.sqrt(variance) / mean;
  // CV < 0.3 = consistent (100), CV > 1.0 = very inconsistent (penalised)
  return Math.round(Math.max(0, Math.min(100, 100 - Math.max(0, cv - 0.3) * 100)));
}

/** 0–100 eye contact score from FaceLandmarker yaw/pitch. */
export function eyeContactScore(events: SignalEvent[]): number {
  const ecEvents = events.filter((e) => e.signal === "eyeContact");
  if (ecEvents.length < 3) return 100;
  // value = 1 when looking at camera, 0 when looking away
  const avg = ecEvents.reduce((s, e) => s + e.value, 0) / ecEvents.length;
  return Math.round(avg * 100);
}

/** 0–100 posture score from shoulder level and head position. */
export function postureScore(events: SignalEvent[]): number {
  const pEvents = events.filter((e) => e.signal === "posture");
  if (pEvents.length < 3) return 100;
  const avg = pEvents.reduce((s, e) => s + e.value, 0) / pEvents.length;
  return Math.round(avg * 100);
}

/** Weighted overall score — fillers + pace dominate, other signals round it out. */
export function sessionScore(events: SignalEvent[], durationMs: number): number {
  const f = fillerScore(events, durationMs);
  const p = paceScore(events);
  const pi = pitchScore(events);
  const v = volumeScore(events);
  const ec = eyeContactScore(events);
  const po = postureScore(events);

  const hasVision = events.some((e) => e.signal === "eyeContact" || e.signal === "posture");
  if (hasVision) {
    return Math.round(f * 0.3 + p * 0.25 + pi * 0.15 + v * 0.1 + ec * 0.1 + po * 0.1);
  }
  return Math.round(f * 0.4 + p * 0.3 + pi * 0.2 + v * 0.1);
}
