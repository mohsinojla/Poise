// Shared domain types for Poise.
//
// The SignalEvent contract is the single integration point of the whole app:
// every signal module (fillers now; pace/vision/audio later) emits these onto
// the fusion bus, and both the ambient UI and the metrics recorder consume them.
// Designed once here so later modules are pure add-ons.

export type SignalKind =
  | "filler"
  | "pace"
  | "eyeContact"
  | "posture"
  | "gesture"
  | "volume"
  | "pitch";

export interface SignalEvent {
  signal: SignalKind;
  /** Milliseconds since session start. */
  t_ms: number;
  /** Signal-specific scalar (for fillers this is always 1 — one occurrence). */
  value: number;
  /** Optional context, e.g. { word: "basically" } for fillers. */
  meta?: Record<string, unknown>;
}

export type SessionMode = "practice" | "shadow";

/** Human-facing label for each signal. */
export const SIGNAL_LABELS: Record<SignalKind, string> = {
  filler: "Filler words",
  pace: "Pace",
  eyeContact: "Eye contact",
  posture: "Posture",
  gesture: "Gestures",
  volume: "Volume",
  pitch: "Vocal variety",
};

/** Short hint shown in the focus picker. */
export const SIGNAL_HINTS: Record<SignalKind, string> = {
  filler: "um, basically, like…",
  pace: "110–150 WPM",
  eyeContact: "looking at camera",
  posture: "shoulders level",
  gesture: "natural hand movement",
  volume: "consistent energy",
  pitch: "avoid monotone",
};

/** Signals available to pick as a focus area — grows as modules land. */
export const AVAILABLE_FOCUS: SignalKind[] = [
  "filler",
  "pace",
  "volume",
  "pitch",
  "eyeContact",
  "posture",
];

/** Healthy WPM band for presentations (110–150 WPM per blueprint). */
export const PACE_MIN_WPM = 110;
export const PACE_MAX_WPM = 150;

/**
 * A completed session — numbers only, never audio/video. This is exactly the
 * shape that M8 will POST to /api/sessions, so persistence is a drop-in later.
 */
export interface SessionRecord {
  id: string;
  startedAt: number; // epoch ms
  durationMs: number;
  mode: SessionMode;
  focusAreas: SignalKind[];
  events: SignalEvent[];
  /** Transcript kept client-side only for the report takeaway; never uploaded. */
  transcript: string;
  scoreOverall: number; // 0–100
}

export const SESSION_STORAGE_PREFIX = "poise:session:";
