// A persistent, prominent trust indicator. On-device processing is a headline
// feature, not a footnote — this badge is always visible during a session.
export function PrivacyBadge({ active }: { active?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-sm text-emerald-700 dark:text-emerald-300">
      <span className="relative flex h-2.5 w-2.5">
        {active && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
        )}
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
      </span>
      <span className="font-medium">
        Processed on your device · never uploaded
      </span>
    </div>
  );
}
