"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TrendChart } from "@/components/TrendChart";
import { SessionList } from "@/components/SessionList";
import { createClient } from "@/lib/db/client";
import type { User } from "@supabase/supabase-js";

interface SessionRow {
  id: string;
  started_at: string;
  duration_ms: number;
  score_overall: number | null;
  mode: string;
  focus_areas: string[];
}

function Skeleton() {
  return (
    <div className="space-y-2 animate-pulse">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-14 rounded-xl bg-muted" />
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const [user, setUser] = useState<User | null | "loading">("loading");
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [fetching, setFetching] = useState(true);
  const supabase = useRef(createClient()).current;

  const fetchSessions = useCallback(async () => {
    const {
      data: { user: u },
    } = await supabase.auth.getUser();
    setUser(u);
    if (!u) {
      setFetching(false);
      return;
    }

    const { data } = await supabase
      .from("sessions")
      .select("id, started_at, duration_ms, score_overall, mode, focus_areas")
      .eq("user_id", u.id)
      .order("started_at", { ascending: true })
      .limit(100);

    setSessions(data ?? []);
    setFetching(false);
  }, [supabase]);

  useEffect(() => {
    fetchSessions();

    // Supabase Realtime — updates the list the moment a row is inserted/deleted
    const channel = supabase
      .channel("dashboard-sessions")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "sessions" },
        () => { void fetchSessions(); },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "sessions" },
        () => { void fetchSessions(); },
      )
      .subscribe();

    // Also refresh when the user navigates back to this tab
    const onVisible = () => {
      if (!document.hidden) void fetchSessions();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      void supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchSessions, supabase]);

  if (user === "loading" || fetching) {
    return (
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-16">
        <div className="h-8 w-48 rounded-lg bg-muted animate-pulse" />
        <Skeleton />
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-2xl space-y-4 px-6 py-16">
        <h1 className="text-3xl font-semibold">Progress dashboard</h1>
        <p className="text-muted-foreground">
          Sign in to save your sessions and track improvement over time.
        </p>
        <Button asChild>
          <Link href="/login">Sign in</Link>
        </Button>
      </main>
    );
  }

  const rows = sessions;

  return (
    <main className="mx-auto max-w-4xl space-y-10 px-6 py-16">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold">Your progress</h1>
          <p className="text-muted-foreground flex items-center gap-2">
            {rows.length} session{rows.length !== 1 ? "s" : ""} recorded
            <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              live
            </span>
          </p>
        </div>
        <Button asChild>
          <Link href="/session">New session</Link>
        </Button>
      </div>

      {rows.length === 0 && (
        <div className="rounded-xl border bg-card p-8 text-center space-y-4">
          <p className="text-muted-foreground">
            No sessions yet. Complete your first practice to start tracking improvement.
          </p>
          <Button asChild>
            <Link href="/session">Start a session</Link>
          </Button>
        </div>
      )}

      {rows.length > 0 && rows.length < 3 && (
        <p className="text-sm text-muted-foreground">
          Trends appear after 3 sessions — {3 - rows.length} more to go.
        </p>
      )}

      {rows.length >= 3 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">Score over time</h2>
          <TrendChart sessions={rows} />
        </section>
      )}

      {rows.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">Session history</h2>
          <SessionList sessions={rows} />
        </section>
      )}
    </main>
  );
}
