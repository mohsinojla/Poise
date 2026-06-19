"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AmbientPanel } from "@/components/AmbientPanel";
import { PrivacyBadge } from "@/components/PrivacyBadge";
import { useCapture } from "@/lib/capture/useCapture";
import { useSpeech } from "@/lib/speech/useSpeech";
import { useFusion } from "@/lib/fusion/useFusion";
import { useAudio } from "@/lib/audio/useAudio";
import { useVision } from "@/lib/vision/useVision";
import { sessionScore, averageWpm, fillerCount } from "@/lib/scoring";
import { saveAudio } from "@/lib/audioStore";
import {
  AVAILABLE_FOCUS,
  SESSION_STORAGE_PREFIX,
  SIGNAL_HINTS,
  SIGNAL_LABELS,
  type SessionMode,
  type SessionRecord,
  type SignalEvent,
  type SignalKind,
} from "@/lib/types";

const MAX_FOCUS = 3;

function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60).toString().padStart(2, "0");
  const s = (total % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function VolumeMeter({ value }: { value: number }) {
  const pct = Math.round(Math.min(100, value * 400));
  const color = pct > 60 ? "bg-emerald-500" : pct > 20 ? "bg-amber-400" : "bg-muted-foreground/30";
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs text-muted-foreground w-14">Volume</span>
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-100 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function SessionPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<"setup" | "live">("setup");
  const [mode, setMode] = useState<SessionMode>("practice");
  const [audioOnly, setAudioOnly] = useState(false);
  const [focusAreas, setFocusAreas] = useState<SignalKind[]>(["filler", "pace"]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [liveFillers, setLiveFillers] = useState(0);
  const [liveWpm, setLiveWpm] = useState<number | null>(null);
  const [liveVolume, setLiveVolume] = useState(0);

  const startTimeRef = useRef(0);
  const eventsRef = useRef<SignalEvent[]>([]);
  const lastReportIdRef = useRef<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const getElapsedMs = useCallback(
    () => (startTimeRef.current ? performance.now() - startTimeRef.current : 0),
    [],
  );
  const getEvents = useCallback(() => eventsRef.current, []);

  const onFiller = useCallback((word: string, tMs: number) => {
    eventsRef.current.push({ signal: "filler", t_ms: tMs, value: 1, meta: { word } });
    setLiveFillers((n) => n + 1);
  }, []);

  const onPace = useCallback((tMs: number, wpm: number) => {
    eventsRef.current.push({ signal: "pace", t_ms: tMs, value: wpm });
    setLiveWpm(Math.round(wpm));
  }, []);

  const {
    status: captureStatus,
    videoRef,
    start: startCapture,
    stop: stopCapture,
    errorMessage: captureError,
  } = useCapture();

  const onAudioEvent = useCallback((e: SignalEvent) => {
    eventsRef.current.push(e);
    if (e.signal === "volume") setLiveVolume(e.value);
  }, []);

  const speech = useSpeech({ onFiller, onPace, getElapsedMs });
  const { startAudio, stopAudio } = useAudio({ onEvent: onAudioEvent, getElapsedMs });
  const { startVision, stopVision } = useVision({ onEvent: onAudioEvent, getElapsedMs, videoRef });

  const { intensities } = useFusion({ getEvents, getElapsedMs, focusAreas, running: phase === "live" });

  const focusIntensities = useMemo(
    () => Object.fromEntries(focusAreas.map((sig) => [sig, intensities[sig] ?? 0])) as Partial<Record<SignalKind, number>>,
    [focusAreas, intensities],
  );

  // Live clock
  useEffect(() => {
    if (phase !== "live") return;
    const id = window.setInterval(() => setElapsedMs(getElapsedMs()), 500);
    return () => window.clearInterval(id);
  }, [phase, getElapsedMs]);

  const toggleFocus = (sig: SignalKind) => {
    setFocusAreas((prev) => {
      if (prev.includes(sig)) return prev.filter((s) => s !== sig);
      if (prev.length >= MAX_FOCUS) return prev;
      return [...prev, sig];
    });
  };

  const handleStart = async () => {
    const stream = await startCapture(audioOnly);
    if (!stream) return;
    eventsRef.current = [];
    audioChunksRef.current = [];
    startTimeRef.current = performance.now();
    setElapsedMs(0);
    setLiveFillers(0);
    setLiveWpm(null);
    setLiveVolume(0);

    // Local audio recording — stays on device, never uploaded
    try {
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        const audioStream = new MediaStream([audioTrack]);
        const mr = new MediaRecorder(audioStream, { mimeType: "audio/webm;codecs=opus" });
        mr.ondataavailable = (ev) => { if (ev.data.size > 0) audioChunksRef.current.push(ev.data); };
        mr.start(1000);
        mediaRecorderRef.current = mr;
      }
    } catch {
      // MediaRecorder not available in this browser — silent fallback
    }

    speech.start();
    startAudio(stream);
    if (!audioOnly) startVision();
    setPhase("live");
  };

  const handleStop = async () => {
    const durationMs = getElapsedMs();
    speech.stop();
    stopAudio();
    stopVision();
    stopCapture();

    // Finalise local recording
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== "inactive") {
      mr.stop();
      await new Promise<void>((resolve) => { mr.onstop = () => resolve(); });
    }
    mediaRecorderRef.current = null;

    setPhase("setup");

    const id = crypto.randomUUID();
    lastReportIdRef.current = id;

    const record: SessionRecord = {
      id,
      startedAt: Date.now() - durationMs,
      durationMs,
      mode,
      focusAreas,
      events: eventsRef.current,
      transcript: speech.transcript,
      scoreOverall: sessionScore(eventsRef.current, durationMs),
    };

    sessionStorage.setItem(SESSION_STORAGE_PREFIX + id, JSON.stringify(record));

    // Save audio blob locally
    if (audioChunksRef.current.length > 0) {
      const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
      saveAudio(id, blob);
    }
    audioChunksRef.current = [];

    // Best-effort persist to Supabase (signed-in users only — 401/403 silent)
    fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record),
    }).catch(() => {});

    router.push(`/report/${id}`);
  };

  if (phase === "setup") {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-8 px-6 py-16">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold">Start a session</h1>
          <p className="text-muted-foreground">
            Pick what to focus on, choose a mode, then begin. Everything runs on your device.
          </p>
        </div>

        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">
            Focus areas (up to {MAX_FOCUS})
          </h2>
          <div className="flex flex-wrap gap-2">
            {AVAILABLE_FOCUS.map((sig) => {
              const active = focusAreas.includes(sig);
              const disabled = !active && focusAreas.length >= MAX_FOCUS;
              return (
                <button
                  key={sig}
                  onClick={() => toggleFocus(sig)}
                  disabled={disabled}
                  className={[
                    "rounded-full border px-4 py-2 text-sm transition-colors",
                    active
                      ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border hover:bg-accent",
                    disabled ? "cursor-not-allowed opacity-50" : "",
                  ].join(" ")}
                >
                  <span className="font-medium">{SIGNAL_LABELS[sig]}</span>
                  <span className="block text-xs opacity-70">{SIGNAL_HINTS[sig]}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-4 rounded-lg border p-4">
          <label className="flex items-center justify-between gap-4">
            <span>
              <span className="font-medium">Shadow mode</span>
              <span className="block text-sm text-muted-foreground">Silent — no live cues, report only.</span>
            </span>
            <Switch checked={mode === "shadow"} onCheckedChange={(v) => setMode(v ? "shadow" : "practice")} />
          </label>
          <label className="flex items-center justify-between gap-4">
            <span>
              <span className="font-medium">Audio-only</span>
              <span className="block text-sm text-muted-foreground">Skip the camera for a mic-only session.</span>
            </span>
            <Switch checked={audioOnly} onCheckedChange={setAudioOnly} />
          </label>
        </section>

        {captureError && <p className="text-sm text-red-500">{captureError}</p>}
        {!speech.supported && (
          <p className="text-sm text-amber-600">
            Live transcription needs Chrome or Edge. Fillers won&apos;t be detected in this browser.
          </p>
        )}

        <div className="flex items-center justify-between">
          <PrivacyBadge />
          <Button
            size="lg"
            onClick={handleStart}
            disabled={focusAreas.length === 0 || captureStatus === "requesting"}
          >
            {captureStatus === "requesting" ? "Requesting…" : "Start session"}
          </Button>
        </div>
      </main>
    );
  }

  // ── Live session ──────────────────────────────────────────────────────────
  const ambientMax = Math.max(0, ...Object.values(focusIntensities).map((v) => v ?? 0));
  const ambientColor =
    ambientMax > 0.6
      ? "text-red-400"
      : ambientMax > 0.3
        ? "text-amber-400"
        : "text-emerald-400";

  return (
    <main className="relative mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-6 px-6 py-12">
      <AmbientPanel intensities={focusIntensities} shadow={mode === "shadow"} />

      {/* Top bar */}
      <div className="z-20 flex w-full items-center justify-between">
        <PrivacyBadge active />
        <span className="font-mono text-2xl font-semibold tabular-nums">{formatClock(elapsedMs)}</span>
      </div>

      {/* Camera feed */}
      <div className="z-20 aspect-video w-full overflow-hidden rounded-xl border bg-black">
        {audioOnly ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            Audio-only session — speak naturally.
          </div>
        ) : (
          <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-cover" />
        )}
      </div>

      {/* Live stats panel */}
      {mode !== "shadow" && (
        <div className="z-20 w-full rounded-xl border bg-card/90 backdrop-blur-sm p-4 space-y-3">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Pace</p>
              <p className={`text-xl font-semibold tabular-nums ${liveWpm && (liveWpm < 110 || liveWpm > 150) ? "text-amber-500" : "text-emerald-500"}`}>
                {liveWpm !== null ? `${liveWpm}` : "—"}
                <span className="text-xs font-normal text-muted-foreground ml-0.5">wpm</span>
              </p>
              <p className="text-xs text-muted-foreground">target 110–150</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Fillers</p>
              <p className={`text-xl font-semibold tabular-nums ${liveFillers > 3 ? "text-amber-500" : "text-foreground"}`}>
                {liveFillers}
              </p>
              <p className="text-xs text-muted-foreground">this session</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Signal</p>
              <p className={`text-xl font-semibold ${ambientColor}`}>
                {ambientMax > 0.6 ? "High" : ambientMax > 0.3 ? "Amber" : "Good"}
              </p>
              <p className="text-xs text-muted-foreground">ambient level</p>
            </div>
          </div>
          <VolumeMeter value={liveVolume} />
        </div>
      )}

      <p className="z-20 text-center text-sm text-muted-foreground">
        {mode === "shadow"
          ? "Shadow mode — no live cues. Your full report will be ready after you stop."
          : "Glance at the edges for feedback · stats update in real time above"}
      </p>

      <Button size="lg" variant="destructive" onClick={handleStop} className="z-20">
        End session
      </Button>
    </main>
  );
}
