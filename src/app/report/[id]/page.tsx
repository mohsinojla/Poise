"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Timeline } from "@/components/Timeline";
import {
  averageWpm,
  eyeContactScore,
  fillerCount,
  fillersPerMinute,
  fillerScore,
  paceScore,
  pitchScore,
  postureScore,
  volumeScore,
} from "@/lib/scoring";
import { getAudio, deleteAudio } from "@/lib/audioStore";
import {
  SESSION_STORAGE_PREFIX,
  type SessionRecord,
  type SignalEvent,
} from "@/lib/types";

// ── helpers ──────────────────────────────────────────────────────────────────

function topFillerWord(events: SignalEvent[]): { word: string; n: number } | null {
  const counts = new Map<string, number>();
  for (const e of events) {
    if (e.signal !== "filler") continue;
    const w = String(e.meta?.word ?? "filler");
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  let best: { word: string; n: number } | null = null;
  for (const [word, n] of counts) {
    if (!best || n > best.n) best = { word, n };
  }
  return best;
}

function busiestMinute(events: SignalEvent[]): number | null {
  const fillers = events.filter((e) => e.signal === "filler");
  if (fillers.length === 0) return null;
  const byMinute = new Map<number, number>();
  for (const e of fillers) {
    const minute = Math.floor(e.t_ms / 60_000) + 1;
    byMinute.set(minute, (byMinute.get(minute) ?? 0) + 1);
  }
  let best = 1; let bestN = -1;
  for (const [minute, n] of byMinute) { if (n > bestN) { bestN = n; best = minute; } }
  return best;
}

function takeaway(record: SessionRecord): string {
  const issues: string[] = [];
  const total = fillerCount(record.events);
  const avgWpm = averageWpm(record.events);

  if (total > 0) {
    const top = topFillerWord(record.events);
    const minute = busiestMinute(record.events);
    let msg = `${total} filler word${total === 1 ? "" : "s"}`;
    if (top) msg += ` — most often "${top.word}" (${top.n}×)`;
    if (minute && record.durationMs > 90_000) msg += ` around minute ${minute}`;
    issues.push(msg);
  }
  if (avgWpm !== null && avgWpm > 150) issues.push(`pace was fast at ${Math.round(avgWpm)} WPM (target 110–150)`);
  if (avgWpm !== null && avgWpm < 110) issues.push(`pace was slow at ${Math.round(avgWpm)} WPM (target 110–150)`);

  if (issues.length === 0) {
    return "Solid session — no filler words, pace in range. Keep building on this.";
  }
  return "Focus area" + (issues.length > 1 ? "s" : "") + ": " + issues.join("; ") + ".";
}

function paceLabel(wpm: number): string {
  if (wpm > 180) return "Very fast — listeners may struggle to follow.";
  if (wpm > 150) return "Slightly fast — try slowing down between points.";
  if (wpm >= 110) return "Right in the zone — conversational and clear.";
  if (wpm >= 90) return "Slightly slow — try picking up the energy slightly.";
  return "Very slow — consider a more energetic delivery.";
}

function eyeContactLabel(score: number): string {
  if (score >= 80) return "Great eye contact — you stayed focused on the camera.";
  if (score >= 60) return "Good — you looked away occasionally. Try to return to camera more often.";
  if (score >= 40) return "Moderate — you were often looking away. Practise anchoring to the lens.";
  return "Low — most of the session you weren't facing the camera directly.";
}

function postureLabel(score: number): string {
  if (score >= 80) return "Strong upright posture throughout.";
  if (score >= 60) return "Mostly good — small adjustments to shoulder level detected.";
  if (score >= 40) return "Some slouching detected — try sitting straighter or standing.";
  return "Posture needs attention — significant leaning or uneven shoulders detected.";
}

function pitchLabel(score: number): string {
  if (score >= 80) return "Excellent vocal variety — your voice stayed expressive and engaging.";
  if (score >= 60) return "Good variety — a few flat stretches but generally animated.";
  if (score >= 40) return "Some monotone sections — try adding more rise/fall to key words.";
  return "Mostly monotone — practise emphasising key words with pitch shifts.";
}

function volumeLabel(score: number): string {
  if (score >= 80) return "Consistent volume — steady and easy to follow.";
  if (score >= 60) return "Mostly consistent with some variation.";
  if (score >= 40) return "Noticeable volume swings — try to maintain a steady projection.";
  if (score === 0) return "Not enough volume data — speak closer to the mic or increase mic gain.";
  return "High volume inconsistency — some sections were much louder or quieter than others.";
}

// ── components ────────────────────────────────────────────────────────────────

function Stat({ label, value, suffix, sub, highlight }: {
  label: string; value: string; suffix?: string; sub?: string; highlight?: boolean;
}) {
  return (
    <div className={["rounded-xl border p-4", highlight ? "bg-emerald-500/10 border-emerald-500/30" : "bg-card"].join(" ")}>
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold">
        {value}
        {suffix && <span className="text-base font-normal text-muted-foreground">{suffix}</span>}
      </div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function ScoreCard({ label, score, tip }: { label: string; score: number; tip: string }) {
  const pct = Math.max(0, Math.min(100, score));
  const color = pct >= 80 ? "bg-emerald-500" : pct >= 60 ? "bg-amber-500" : "bg-red-500";
  const textColor = pct >= 80 ? "text-emerald-600" : pct >= 60 ? "text-amber-600" : "text-red-600";
  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-medium">{label}</span>
        <span className={`text-lg font-bold tabular-nums ${textColor}`}>{pct}<span className="text-sm font-normal text-muted-foreground">/100</span></span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className={["h-full rounded-full transition-all", color].join(" ")} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm text-muted-foreground leading-snug">{tip}</p>
    </div>
  );
}

// ── main page ─────────────────────────────────────────────────────────────────

export default function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [state, setState] = useState<{ loaded: boolean; record: SessionRecord | null }>({ loaded: false, record: null });
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { loaded, record } = state;

  useEffect(() => {
    const raw = sessionStorage.getItem(SESSION_STORAGE_PREFIX + id);
    let parsed: SessionRecord | null = null;
    if (raw) { try { parsed = JSON.parse(raw) as SessionRecord; } catch { parsed = null; } }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ loaded: true, record: parsed });
    setAudioUrl(getAudio(id));
  }, [id]);

  if (!loaded) return <main className="mx-auto max-w-2xl px-6 py-16 text-muted-foreground">Loading…</main>;

  if (!record) {
    return (
      <main className="mx-auto max-w-2xl space-y-4 px-6 py-16">
        <h1 className="text-2xl font-semibold">Report not found</h1>
        <p className="text-muted-foreground">This session is stored only in this browser tab and may have expired.</p>
        <Button asChild><Link href="/session">Start a session</Link></Button>
      </main>
    );
  }

  const handleDelete = async () => {
    if (!confirm("Delete this session permanently? This cannot be undone.")) return;
    setDeleting(true);
    sessionStorage.removeItem(SESSION_STORAGE_PREFIX + id);
    deleteAudio(id);
    await fetch(`/api/sessions/${id}`, { method: "DELETE" }).catch(() => {});
    router.push("/dashboard");
  };

  const fpm = fillersPerMinute(record.events, record.durationMs);
  const avgWpm = averageWpm(record.events);
  const fScore = fillerScore(record.events, record.durationMs);
  const pScore = paceScore(record.events);
  const piScore = pitchScore(record.events);
  const vScore = volumeScore(record.events);
  const ecScore = eyeContactScore(record.events);
  const poScore = postureScore(record.events);
  const hasVision = record.events.some((e) => e.signal === "eyeContact" || e.signal === "posture");

  const durationMin = record.durationMs / 60_000;
  const wordsSpoken = avgWpm !== null ? Math.round(avgWpm * durationMin) : null;

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-6 py-12">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold">Session report</h1>
          <p className="text-muted-foreground">
            {new Date(record.startedAt).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
            {" · "}{Math.round(record.durationMs / 1000)}s · {record.mode} mode
          </p>
        </div>
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="text-sm text-muted-foreground hover:text-red-500 transition-colors disabled:opacity-50"
        >
          {deleting ? "Deleting…" : "Delete"}
        </button>
      </div>

      {/* Takeaway */}
      <section className="rounded-xl border-l-4 border-emerald-500 bg-card px-5 py-4">
        <p className="font-medium">{takeaway(record)}</p>
      </section>

      {/* Stats grid */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Overall score" value={`${record.scoreOverall}`} suffix="/100" highlight />
        <Stat label="Filler words" value={`${fillerCount(record.events)}`} sub={`${fpm.toFixed(1)}/min`} />
        {avgWpm !== null && <Stat label="Avg pace" value={`${Math.round(avgWpm)}`} suffix=" WPM" />}
        {wordsSpoken !== null && <Stat label="Words spoken" value={`${wordsSpoken}`} />}
      </section>

      {/* Local audio playback */}
      {audioUrl && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Replay (local only — never uploaded)</h2>
          <audio controls src={audioUrl} className="w-full rounded-lg" />
        </section>
      )}

      {/* Signal scores */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Signal breakdown</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <ScoreCard label="Filler words" score={fScore}
            tip={fScore === 100 ? "Perfect — zero fillers detected." : `${fillerCount(record.events)} filler${fillerCount(record.events) === 1 ? "" : "s"} at ${fpm.toFixed(1)}/min. Target is under 3/min.`} />
          <ScoreCard label="Pace" score={pScore}
            tip={avgWpm !== null ? paceLabel(avgWpm) : "No pace data — use Chrome/Edge for live transcription."} />
          <ScoreCard label="Vocal variety" score={piScore} tip={pitchLabel(piScore)} />
          <ScoreCard label="Volume consistency" score={vScore} tip={volumeLabel(vScore)} />
          {hasVision && <ScoreCard label="Eye contact" score={ecScore} tip={eyeContactLabel(ecScore)} />}
          {hasVision && <ScoreCard label="Posture" score={poScore} tip={postureLabel(poScore)} />}
        </div>
      </section>

      {/* Transcript */}
      {record.transcript && record.transcript.trim().length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Transcript</h2>
          <div className="rounded-xl border bg-card p-4 text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap max-h-48 overflow-y-auto">
            {record.transcript}
          </div>
        </section>
      )}

      {/* Timeline */}
      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Signal timeline</h2>
        <Timeline events={record.events} durationMs={record.durationMs} />
      </section>

      {/* Actions */}
      <div className="flex gap-3 pt-2">
        <Button asChild><Link href="/session">New session</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard">Dashboard</Link></Button>
      </div>
    </main>
  );
}
