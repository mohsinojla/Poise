// Module-level store for local audio recordings.
// Blob URLs survive client-side Next.js navigation but are cleared on full page reload.
// Audio never leaves the device — no upload, no cloud.

const store = new Map<string, string>(); // sessionId → blob URL

export function saveAudio(id: string, blob: Blob): void {
  const existing = store.get(id);
  if (existing) URL.revokeObjectURL(existing);
  store.set(id, URL.createObjectURL(blob));
}

export function getAudio(id: string): string | null {
  return store.get(id) ?? null;
}

export function deleteAudio(id: string): void {
  const url = store.get(id);
  if (url) URL.revokeObjectURL(url);
  store.delete(id);
}
