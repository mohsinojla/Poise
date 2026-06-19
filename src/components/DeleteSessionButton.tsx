"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteSessionButton({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault(); // don't trigger the parent Link
    if (!confirm("Delete this session? This cannot be undone.")) return;
    setLoading(true);
    await fetch(`/api/sessions/${id}`, { method: "DELETE" }).catch(() => {});
    router.refresh();
  };

  return (
    <button
      onClick={handleDelete}
      disabled={loading}
      className="ml-3 shrink-0 text-xs text-muted-foreground hover:text-red-500 transition-colors disabled:opacity-50"
    >
      {loading ? "…" : "Delete"}
    </button>
  );
}
