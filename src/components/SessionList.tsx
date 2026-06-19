"use client";

import Link from "next/link";
import { DeleteSessionButton } from "./DeleteSessionButton";

interface SessionRow {
  id: string;
  started_at: string;
  duration_ms: number;
  score_overall: number | null;
  mode: string;
  focus_areas: string[];
}

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function SessionList({ sessions }: { sessions: SessionRow[] }) {
  return (
    <div className="divide-y rounded-xl border">
      {[...sessions].reverse().map((s) => (
        <div key={s.id} className="flex items-center gap-2 px-4 py-3 hover:bg-accent transition-colors">
          <Link href={`/report/${s.id}`} className="flex flex-1 items-center justify-between min-w-0">
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-medium">
                {new Date(s.started_at).toLocaleDateString(undefined, {
                  weekday: "short", month: "short", day: "numeric",
                  hour: "2-digit", minute: "2-digit",
                })}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {formatDuration(s.duration_ms)} · {s.mode} · {s.focus_areas.join(", ")}
              </p>
            </div>
            {s.score_overall !== null && (
              <span className={[
                "ml-3 shrink-0 rounded-full px-3 py-1 text-sm font-semibold",
                s.score_overall >= 80 ? "bg-emerald-500/15 text-emerald-700"
                  : s.score_overall >= 60 ? "bg-amber-500/15 text-amber-700"
                  : "bg-red-500/15 text-red-700",
              ].join(" ")}>
                {s.score_overall}
              </span>
            )}
          </Link>
          <DeleteSessionButton id={s.id} />
        </div>
      ))}
    </div>
  );
}
