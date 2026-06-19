import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/db/server";

// Handles the OAuth / magic-link redirect from Supabase.
// Exchanges the one-time code for a session cookie then redirects home.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Auth failed — redirect to login with an error hint.
  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}
