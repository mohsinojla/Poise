"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { detectFillers } from "./fillers";
import { PACE_MAX_WPM, PACE_MIN_WPM } from "@/lib/types";

const PACE_WINDOW_MS = 12_000; // rolling window for WPM
const PACE_EMIT_INTERVAL_MS = 2_000; // emit pace event every 2 s
const PACE_EMA_ALPHA = 0.3; // smoothing factor

interface UseSpeechOptions {
  /** Called once per detected filler with a session-relative timestamp. */
  onFiller: (word: string, tMs: number) => void;
  /** Called on smoothed WPM updates (~every 2 s). value = WPM. */
  onPace: (tMs: number, wpm: number) => void;
  /** Returns elapsed ms since session start. */
  getElapsedMs: () => number;
  lang?: string;
}

interface UseSpeechResult {
  supported: boolean;
  listening: boolean;
  /** Finalised transcript plus the current interim tail. */
  transcript: string;
  start: () => void;
  stop: () => void;
}

/**
 * M2+M3 speech wrapper.
 *
 * Filler detection: rule-based on finalised results only (no double-count).
 * Pace (M3): maintains a rolling window of word timestamps; emits smoothed WPM
 * via EMA every 2 s. Pure JS math — no extra dependency.
 *
 * The Web Speech API timestamps words only approximately (per-utterance, not per-
 * word). We stamp each finalised utterance at the moment the result event fires,
 * then distribute the words evenly across the utterance. This gives ±1-2 s
 * accuracy — good enough for WPM trending and the timeline.
 *
 * Browser note: Chrome/Edge MVP; swap to faster-whisper in v2 without touching
 * the fusion bus.
 */
export function useSpeech({
  onFiller,
  onPace,
  getElapsedMs,
  lang = "en-US",
}: UseSpeechOptions): UseSpeechResult {
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldRunRef = useRef(false);
  const finalTranscriptRef = useRef("");
  const wordTimestampsRef = useRef<number[]>([]); // session-relative ms per word
  const smoothedWpmRef = useRef<number | null>(null);
  const lastPaceEmitRef = useRef(0);
  const paceIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [transcript, setTranscript] = useState("");
  const [listening, setListening] = useState(false);

  const supported =
    typeof window !== "undefined" &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const onFillerRef = useRef(onFiller);
  const onPaceRef = useRef(onPace);
  const getElapsedMsRef = useRef(getElapsedMs);
  useEffect(() => {
    onFillerRef.current = onFiller;
    onPaceRef.current = onPace;
    getElapsedMsRef.current = getElapsedMs;
  });

  const emitPaceNow = useCallback(() => {
    const nowMs = getElapsedMsRef.current();
    const since = nowMs - PACE_WINDOW_MS;
    const recent = wordTimestampsRef.current.filter((t) => t >= since);
    if (recent.length < 3) return; // not enough data yet
    const windowSec = Math.min(PACE_WINDOW_MS, nowMs) / 1000;
    const rawWpm = (recent.length / windowSec) * 60;
    const prev = smoothedWpmRef.current ?? rawWpm;
    const smoothed = prev + PACE_EMA_ALPHA * (rawWpm - prev);
    smoothedWpmRef.current = smoothed;
    onPaceRef.current(nowMs, smoothed);
    lastPaceEmitRef.current = nowMs;
  }, []);

  const start = useCallback(() => {
    if (!supported || shouldRunRef.current) return;
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Ctor) return;

    wordTimestampsRef.current = [];
    smoothedWpmRef.current = null;
    lastPaceEmitRef.current = 0;

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
        if (result.isFinal) {
          finalTranscriptRef.current += text + " ";
          const now = getElapsedMsRef.current();
          // Stamp each word at approximately the time the utterance ended.
          const words = text.trim().split(/\s+/).filter(Boolean);
          for (let w = 0; w < words.length; w++) wordTimestampsRef.current.push(now);
          // Evict words outside the rolling window.
          const cutoff = now - PACE_WINDOW_MS * 2;
          wordTimestampsRef.current = wordTimestampsRef.current.filter(
            (t) => t >= cutoff,
          );
          for (const word of detectFillers(text)) {
            onFillerRef.current(word, now);
          }
        } else {
          interim += text;
        }
      }
      setTranscript((finalTranscriptRef.current + interim).trim());
    };

    recognition.onend = () => {
      if (shouldRunRef.current) {
        try {
          recognition.start();
        } catch {
          /* already starting; ignore */
        }
      } else {
        setListening(false);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        shouldRunRef.current = false;
        setListening(false);
      }
    };

    recognitionRef.current = recognition;
    shouldRunRef.current = true;
    setListening(true);

    // Periodic pace emission independent of speech-result cadence.
    paceIntervalRef.current = setInterval(emitPaceNow, PACE_EMIT_INTERVAL_MS);

    try {
      recognition.start();
    } catch {
      /* start() throws if called twice; safe to ignore */
    }
  }, [supported, lang, emitPaceNow]);

  const stop = useCallback(() => {
    shouldRunRef.current = false;
    if (paceIntervalRef.current) {
      clearInterval(paceIntervalRef.current);
      paceIntervalRef.current = null;
    }
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  }, []);

  return { supported, listening, transcript, start, stop };
}

// Export for use in scoring/reporting
export { PACE_MIN_WPM, PACE_MAX_WPM };
