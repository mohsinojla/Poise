import type { SignalEvent } from "@/lib/types";

/**
 * SignalBus — a tiny in-process pub/sub for SignalEvents.
 *
 * Every signal source (M2 fillers today; M3/M4/M5 later) calls `emit`; the
 * fusion layer and the metrics recorder `subscribe`. Keeping this dependency-free
 * and synchronous makes the data flow trivial to reason about at real-time rates.
 */
export type SignalListener = (event: SignalEvent) => void;

export class SignalBus {
  private listeners = new Set<SignalListener>();

  emit(event: SignalEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  subscribe(listener: SignalListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  clear(): void {
    this.listeners.clear();
  }
}
