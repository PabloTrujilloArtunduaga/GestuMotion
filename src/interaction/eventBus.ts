import type { InteractionEvent, InteractionEventType } from "./events";

export type InteractionEventHandler = (event: InteractionEvent) => void;

/**
 * Lightweight typed pub/sub. No React coupling: high-frequency events are
 * consumed by imperative handlers, never setState.
 */
export class InteractionEventBus {
  private readonly handlers = new Map<InteractionEventType, Set<InteractionEventHandler>>();
  private readonly anyHandlers = new Set<InteractionEventHandler>();

  on(type: InteractionEventType, handler: InteractionEventHandler): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  /** Subscribes to every event type (diagnostics, event log). */
  onAny(handler: InteractionEventHandler): () => void {
    this.anyHandlers.add(handler);
    return () => {
      this.anyHandlers.delete(handler);
    };
  }

  emit(event: InteractionEvent): void {
    const set = this.handlers.get(event.type);
    if (set) {
      for (const handler of set) handler(event);
    }
    for (const handler of this.anyHandlers) handler(event);
  }

  clear(): void {
    this.handlers.clear();
    this.anyHandlers.clear();
  }
}

let eventCounter = 0;

/** Monotonic-enough ids without requiring crypto.randomUUID in every browser context. */
export function createEventId(timestamp: number): string {
  eventCounter += 1;
  return `evt-${Math.round(timestamp * 1000).toString(36)}-${eventCounter.toString(36)}`;
}
