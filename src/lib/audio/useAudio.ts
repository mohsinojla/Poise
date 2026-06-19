"use client";

import { useCallback, useEffect, useRef } from "react";
import { PitchDetector } from "pitchy";
import type { SignalEvent } from "@/lib/types";

// M5 — on-device audio analysis. All processing stays in the browser;
// no audio is ever uploaded. Two measurements:
//
//   Volume (RMS): raw energy of the mic signal each frame. Values near zero
//     mean the user is trailing off or silent. We track consistency.
//
//   Pitch (fundamental freq via autocorrelation): monotone = low variance
//     of pitch over time. Users often don't know they're monotone — this
//     is the "I didn't know I did that" metric.

const FRAME_INTERVAL_MS = 150; // analysis rate (~6.7 Hz)
const PITCH_WINDOW_MS = 6_000; // rolling window for variance
const CALIBRATION_MS = 3_000; // ignore first 3 s while user settles
const NOISE_GATE_RMS = 0.01; // ignore very quiet frames (background noise)

function rms(buffer: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
  return Math.sqrt(sum / buffer.length);
}

/** Normalised pitch variance: 0 = totally flat, ~1 = very expressive. */
function pitchVariance(pitchHistory: number[]): number {
  if (pitchHistory.length < 3) return 0;
  const mean = pitchHistory.reduce((s, v) => s + v, 0) / pitchHistory.length;
  const variance =
    pitchHistory.reduce((s, v) => s + (v - mean) ** 2, 0) /
    pitchHistory.length;
  // Normalise: standard deviation / mean gives coefficient of variation.
  // Typical expressive speech: cv ≈ 0.15–0.3.
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  return Math.min(1, cv / 0.3);
}

interface UseAudioOptions {
  onEvent: (event: SignalEvent) => void;
  getElapsedMs: () => number;
}

interface UseAudioResult {
  startAudio: (stream: MediaStream) => void;
  stopAudio: () => void;
}

export function useAudio({
  onEvent,
  getElapsedMs,
}: UseAudioOptions): UseAudioResult {
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pitchHistoryRef = useRef<number[]>([]);
  const detectorRef = useRef<PitchDetector<Float32Array> | null>(null);

  const onEventRef = useRef(onEvent);
  const getElapsedMsRef = useRef(getElapsedMs);
  useEffect(() => {
    onEventRef.current = onEvent;
    getElapsedMsRef.current = getElapsedMs;
  });

  const startAudio = useCallback((stream: MediaStream) => {
    if (ctxRef.current) return; // already running

    const ctx = new AudioContext();
    ctxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    sourceRef.current = source;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    analyserRef.current = analyser;

    detectorRef.current = PitchDetector.forFloat32Array(analyser.fftSize);
    const buffer = new Float32Array(analyser.fftSize);

    intervalRef.current = setInterval(() => {
      const elapsedMs = getElapsedMsRef.current();
      if (elapsedMs < CALIBRATION_MS) return; // skip calibration window

      analyser.getFloatTimeDomainData(buffer);
      const energy = rms(buffer);

      // Volume event — every frame.
      onEventRef.current({
        signal: "volume",
        t_ms: elapsedMs,
        value: energy,
      });

      // Pitch — only on voiced frames above the noise gate.
      if (energy > NOISE_GATE_RMS && detectorRef.current) {
        const [pitch, clarity] = detectorRef.current.findPitch(
          buffer,
          ctx.sampleRate,
        );
        if (clarity > 0.9 && pitch > 50 && pitch < 500) {
          pitchHistoryRef.current.push(pitch);
          // Evict samples outside the rolling window (approximate — we use count).
          const maxSamples = Math.ceil(PITCH_WINDOW_MS / FRAME_INTERVAL_MS);
          if (pitchHistoryRef.current.length > maxSamples)
            pitchHistoryRef.current.shift();

          // Emit the current pitch variance (normalised, 0–1).
          const variance = pitchVariance(pitchHistoryRef.current);
          onEventRef.current({
            signal: "pitch",
            t_ms: elapsedMs,
            value: variance,
          });
        }
      }
    }, FRAME_INTERVAL_MS);
  }, []);

  const stopAudio = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    analyserRef.current = null;
    pitchHistoryRef.current = [];
  }, []);

  return { startAudio, stopAudio };
}
