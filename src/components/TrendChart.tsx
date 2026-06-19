"use client";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

interface SessionRow {
  id: string;
  started_at: string;
  score_overall: number | null;
  duration_ms: number;
}

// M9 trend chart — score over time across sessions.
// Only rendered when ≥3 sessions exist (enforced by the dashboard page).
export function TrendChart({ sessions }: { sessions: SessionRow[] }) {
  const data = sessions
    .filter((s) => s.score_overall !== null)
    .map((s, i) => ({
      session: i + 1,
      date: new Date(s.started_at).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      }),
      score: s.score_overall,
    }));

  if (data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No scored sessions yet — run a full session to see your score.
      </p>
    );
  }

  const best = Math.max(...data.map((d) => d.score ?? 0));
  const latest = data[data.length - 1]?.score ?? 0;
  const delta = data.length >= 2 ? latest - (data[0]?.score ?? latest) : null;

  return (
    <div className="space-y-4">
      {delta !== null && (
        <p className="text-sm">
          Overall score{" "}
          <span
            className={
              delta >= 0 ? "text-emerald-600 font-medium" : "text-red-500 font-medium"
            }
          >
            {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)} pts
          </span>{" "}
          since your first session · personal best{" "}
          <span className="font-medium">{best}/100</span>
        </p>
      )}
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.3} />
            <XAxis dataKey="date" tick={{ fontSize: 12 }} />
            <YAxis domain={[0, 100]} unit="" width={36} />
            <Tooltip
              formatter={(v) => [`${v}/100`, "Score"]}
              labelFormatter={(l) => `${l}`}
            />
            <Legend />
            <Line
              type="monotone"
              dataKey="score"
              stroke="#10b981"
              strokeWidth={2}
              dot={{ r: 4, fill: "#10b981" }}
              name="Score"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
