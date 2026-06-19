import { createServerSupabaseClient } from "@/lib/db/server";

export type Plan = "free" | "pro";

// Returns the user's current plan. Defaults to "free" if no profile row exists.
export async function getUserPlan(userId: string): Promise<Plan> {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("profiles")
    .select("plan")
    .eq("id", userId)
    .single();
  return (data?.plan as Plan) ?? "free";
}

// Free tier gating — currently disabled (all users get full access).
// Re-enable by replacing the body with the commented-out logic below.
export async function isFreeTierLimitReached(_userId: string): Promise<boolean> {
  return false;
}
