import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { createServerSupabaseClient } from "@/lib/db/server";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "", {
  apiVersion: "2026-05-27.dahlia",
});

// POST /api/stripe — Stripe webhook endpoint.
// Stripe is the single source of truth for subscription status.
// Verify the signature first; update subscriptions table on relevant events.
export async function POST(request: NextRequest) {
  const body = await request.text();
  const sig = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? "";

  if (!sig || !webhookSecret) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: `Webhook error: ${message}` }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id;
      const subscriptionId = session.subscription as string | null;
      if (userId && subscriptionId) {
        await supabase.from("subscriptions").upsert({
          user_id: userId,
          stripe_id: subscriptionId,
          status: "active",
          period_end: null,
        });
        await supabase.from("profiles").update({ plan: "pro" }).eq("id", userId);
      }
      break;
    }
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      const userId = sub.metadata?.user_id;
      if (userId) {
        await supabase.from("subscriptions").upsert({
          user_id: userId,
          stripe_id: sub.id,
          status: sub.status,
          period_end: null,
        });
        const plan = sub.status === "active" ? "pro" : "free";
        await supabase.from("profiles").update({ plan }).eq("id", userId);
      }
      break;
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      const userId = sub.metadata?.user_id;
      if (userId) {
        await supabase.from("subscriptions").upsert({
          user_id: userId,
          stripe_id: sub.id,
          status: "canceled",
          period_end: null,
        });
        await supabase.from("profiles").update({ plan: "free" }).eq("id", userId);
      }
      break;
    }
  }

  return NextResponse.json({ received: true });
}
