import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/db/server";
import type { SessionRecord } from "@/lib/types";
import type { Json } from "@/lib/db/database.types";
import { isFreeTierLimitReached } from "@/lib/billing";

// POST /api/sessions
// Persists a completed session (numbers only — no audio, no video).
// The client sends the full SessionRecord JSON; we write sessions +
// metric_events in a single transaction-like sequence (Postgres FK cascade
// handles cleanup if the session insert fails after the fact).
//
// RLS ensures the insert is rejected unless auth.uid() == user_id.
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Free tier: max 3 saved sessions per calendar month.
  if (await isFreeTierLimitReached(user.id)) {
    return NextResponse.json(
      { error: "limit_reached", message: "Free plan limit: 3 sessions per month." },
      { status: 403 },
    );
  }

  let body: SessionRecord;
  try {
    body = (await request.json()) as SessionRecord;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Insert the session row.
  const { data: sessionRow, error: sessionError } = await supabase
    .from("sessions")
    .insert({
      id: body.id,
      user_id: user.id,
      started_at: new Date(body.startedAt).toISOString(),
      duration_ms: body.durationMs,
      score_overall: body.scoreOverall,
      mode: body.mode,
      focus_areas: body.focusAreas,
      transcript: body.transcript ?? null,
    })
    .select("id")
    .single();

  if (sessionError) {
    return NextResponse.json({ error: sessionError.message }, { status: 500 });
  }

  // Batch-insert metric events (numbers only).
  if (body.events.length > 0) {
    const rows = body.events.map((e) => ({
      session_id: sessionRow.id,
      t_ms: e.t_ms,
      signal: e.signal as string,
      value: e.value,
      meta: (e.meta ?? null) as Json,
    }));

    const { error: eventsError } = await supabase
      .from("metric_events")
      .insert(rows);

    if (eventsError) {
      // Non-fatal: session is saved, metric events are best-effort.
      console.error("metric_events insert failed:", eventsError.message);
    }
  }

  return NextResponse.json({ id: sessionRow.id }, { status: 201 });
}

// GET /api/sessions — list the current user's sessions for the dashboard.
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("sessions")
    .select(
      "id, started_at, duration_ms, score_overall, mode, focus_areas, created_at",
    )
    .order("started_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ sessions: data });
}
