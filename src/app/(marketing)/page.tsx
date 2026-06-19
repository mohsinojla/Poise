import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PrivacyBadge } from "@/components/PrivacyBadge";

export default function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-8 px-6 py-16 text-center">
      <PrivacyBadge />
      <h1 className="text-balance text-5xl font-semibold tracking-tight">
        Poise
      </h1>
      <p className="max-w-xl text-balance text-lg text-muted-foreground">
        A real-time communication coach. It listens while you present and gives
        calm, in-the-moment feedback — then a report you can scrub through.
        Everything runs on your device; nothing is ever uploaded.
      </p>
      <div className="flex flex-col items-center gap-3">
        <Button asChild size="lg">
          <Link href="/session">Start a session</Link>
        </Button>
        <p className="text-sm text-muted-foreground">
          Best in Chrome or Edge.
        </p>
      </div>
    </main>
  );
}
