import { describe, expect, it } from "vitest";
import { InteractionEventBus, createEventId } from "./eventBus";
import type { InteractionEvent } from "./events";

function event(partial: Partial<InteractionEvent> = {}): InteractionEvent {
  return {
    id: "e1",
    type: "GESTURE_STARTED",
    timestamp: 100,
    source: "hand",
    gestureId: "pinch",
    confidence: 0.9,
    state: "active",
    ...partial,
  };
}

describe("InteractionEventBus", () => {
  it("delivers events to handlers of the matching type only", () => {
    const bus = new InteractionEventBus();
    const started: string[] = [];
    const lost: string[] = [];
    bus.on("GESTURE_STARTED", (e) => started.push(e.id));
    bus.on("HAND_LOST", (e) => lost.push(e.id));

    bus.emit(event());
    bus.emit(event({ id: "e2", type: "HAND_LOST" }));

    expect(started).toEqual(["e1"]);
    expect(lost).toEqual(["e2"]);
  });

  it("returns an unsubscribe function", () => {
    const bus = new InteractionEventBus();
    let calls = 0;
    const off = bus.on("GESTURE_STARTED", () => {
      calls += 1;
    });
    bus.emit(event());
    off();
    bus.emit(event());
    expect(calls).toBe(1);
  });

  it("supports onAny for diagnostics and supports unsubscribing", () => {
    const bus = new InteractionEventBus();
    const seen: string[] = [];
    const off = bus.onAny((e) => seen.push(e.type));
    bus.emit(event());
    bus.emit(event({ id: "e2", type: "HAND_DETECTED" }));
    off();
    bus.emit(event({ id: "e3", type: "HAND_LOST" }));
    expect(seen).toEqual(["GESTURE_STARTED", "HAND_DETECTED"]);
  });

  it("clear removes every handler", () => {
    const bus = new InteractionEventBus();
    let calls = 0;
    bus.on("GESTURE_STARTED", () => {
      calls += 1;
    });
    bus.onAny(() => {
      calls += 1;
    });
    bus.clear();
    bus.emit(event());
    expect(calls).toBe(0);
  });

  it("creates unique event ids", () => {
    const ids = new Set(Array.from({ length: 50 }, () => createEventId(1000)));
    expect(ids.size).toBe(50);
  });
});
