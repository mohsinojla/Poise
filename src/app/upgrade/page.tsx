"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PrivacyBadge } from "@/components/PrivacyBadge";

const FREE_FEATURES = [
  "3 sessions per month",
  "2 focus areas per session",
  "Full in-session ambient feedback",
  "Local session reports",
  "Filler word + pace detection",
];

const PRO_FEATURES = [
  "Unlimited sessions",
  "All 6 signal types (eye contact, posture, gesture, pitch, volume, pace)",
  "Progress dashboard with trend charts",
  "Full session history",
  "Priority support",
];

export default function UpgradePage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUpgrade = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/stripe/checkout", { method: "POST" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "Something went wrong.");
        setLoading(false);
        return;
      }
      const { url } = (await res.json()) as { url: string };
      window.location.href = url;
    } catch {
      setError("Network error — please try again.");
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto max-w-3xl px-6 py-16 space-y-12">
      <div className="space-y-2 text-center">
        <h1 className="text-4xl font-semibold">Upgrade to Poise Pro</h1>
        <p className="text-muted-foreground">
          Practise without limits. Every signal, every session, full history.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {/* Free */}
        <div className="rounded-xl border bg-card p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-muted-foreground">Free</p>
            <p className="text-3xl font-semibold">$0</p>
            <p className="text-sm text-muted-foreground">forever</p>
          </div>
          <ul className="space-y-2 text-sm">
            {FREE_FEATURES.map((f) => (
              <li key={f} className="flex gap-2">
                <span className="text-muted-foreground">○</span>
                {f}
              </li>
            ))}
          </ul>
          <Button variant="outline" className="w-full" disabled>
            Current plan
          </Button>
        </div>

        {/* Pro */}
        <div className="rounded-xl border-2 border-emerald-500 bg-card p-6 space-y-4 relative">
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-500 px-3 py-0.5 text-xs font-medium text-white">
            Recommended
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-muted-foreground">Pro</p>
            <p className="text-3xl font-semibold">$12</p>
            <p className="text-sm text-muted-foreground">per month</p>
          </div>
          <ul className="space-y-2 text-sm">
            {PRO_FEATURES.map((f) => (
              <li key={f} className="flex gap-2">
                <span className="text-emerald-500">✓</span>
                {f}
              </li>
            ))}
          </ul>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <Button
            className="w-full bg-emerald-500 hover:bg-emerald-600 text-white"
            onClick={handleUpgrade}
            disabled={loading}
          >
            {loading ? "Redirecting to checkout…" : "Upgrade to Pro"}
          </Button>
        </div>
      </div>

      <div className="flex justify-center">
        <PrivacyBadge />
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Payments handled securely by Stripe. Cancel anytime.
      </p>
    </main>
  );
}
