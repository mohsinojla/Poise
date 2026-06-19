"use client";

import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Scatter,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Legend,
} from "recharts";
import type { SignalEvent } from "@/lib/types";
import { PACE_MAX_WPM, PACE_MIN_WPM } from "@/lib/types";

interface FillerPoint {
  t: number;
  filler: number; // always 0.5 — used as y position in the filler lane
  word: string;
}

interface PacePoint {
  t: number;
  wpm: number;
}

/**
 * M7 multi-lane scrubable timeline.
 *
 * Lane 1 (scatter dots, amber): filler moments — hover to see the word.
 * Lane 2 (line, blue): smoothed pace (WPM) over time, with healthy-band bands.
 *
 * Design rule: charts support the plain-language takeaway above them. Unused
 * lanes are hidden to avoid empty axes confusing the user.
 */
export function Timeline({
  events,
  durationMs,
}: {
  events: SignalEvent[];
  durationMs: number;
}) {
  const maxSec = Math.max(10, Math.ceil(durationMs / 1000));

  const fillerPoints: FillerPoint[] = events
    .filter((e) => e.signal === "filler")
    .map((e) => ({
      t: Math.round((e.t_ms / 1000) * 10) / 10,
      filler: 0.5,
      word: String(e.meta?.word ?? "filler"),
    }));

  const pacePoints: PacePoint[] = events
    .filter((e) => e.signal === "pace")
    .map((e) => ({
      t: Math.round((e.t_ms / 1000) * 10) / 10,
      wpm: Math.round(e.value),
    }))
    .sort((a, b) => a.t - b.t);

  const hasPace = pacePoints.length > 0;
  const hasFillers = fillerPoints.length > 0;

  if (!hasPace && !hasFillers) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No signals recorded in this session.
      </p>
    );
  }

  // When both lanes are present, merge them by time key for ComposedChart.
  const mergedData = (() => {
    const map = new Map<number, { t: number; wpm?: number }>();
    for (const p of pacePoints) map.set(p.t, { t: p.t, wpm: p.wpm });
    return Array.from(map.values()).sort((a, b) => a.t - b.t);
  })();

  return (
    <div className="space-y-4">
      {hasPace && (
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Pace (WPM)</p>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={mergedData}
                margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.3} />
                <XAxis
                  dataKey="t"
                  type="number"
                  domain={[0, maxSec]}
                  tickCount={Math.min(10, maxSec + 1)}
                  unit="s"
                />
                <YAxis domain={[60, 220]} unit=" wpm" width={60} />
                <Tooltip
                  formatter={(v) => [`${v} WPM`, "Pace"]}
                  labelFormatter={(l) => `${l}s`}
                />
                <Legend />
                {/* Healthy band boundaries */}
                <ReferenceLine
                  y={PACE_MIN_WPM}
                  stroke="#10b981"
                  strokeDasharray="4 4"
                  label={{ value: "110", position: "left", fontSize: 10 }}
                />
                <ReferenceLine
                  y={PACE_MAX_WPM}
                  stroke="#10b981"
                  strokeDasharray="4 4"
                  label={{ value: "150", position: "left", fontSize: 10 }}
                />
                <Line
                  type="monotone"
                  dataKey="wpm"
                  dot={false}
                  stroke="#3b82f6"
                  strokeWidth={2}
                  name="Pace"
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {hasFillers && (
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Fillers</p>
          <div className="h-24 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.3} />
                <XAxis
                  type="number"
                  dataKey="t"
                  domain={[0, maxSec]}
                  tickCount={Math.min(10, maxSec + 1)}
                  unit="s"
                />
                <YAxis type="number" dataKey="filler" domain={[0, 1]} hide />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as FillerPoint;
                    return (
                      <div className="rounded-md border bg-background px-3 py-2 text-sm shadow-sm">
                        <span className="font-medium">&ldquo;{p.word}&rdquo;</span>{" "}
                        <span className="text-muted-foreground">at {p.t}s</span>
                      </div>
                    );
                  }}
                />
                <Scatter data={fillerPoints} fill="#f59e0b" name="Filler" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
