import { describe, expect, it } from "vitest";
import { DEFAULT_GESTURE_CONFIG, GestureStateMachine } from "./stateMachine";
import type { PoseScores } from "./types";

function scores(partial: Partial<PoseScores>): PoseScores {
  return {
    open_palm: 0,
    closed_fist: 0,
    index_point: 0,
    pinch: 0,
    peace: 0,
    thumb_up: 0,
    thumb_down: 0,
    ...partial,
  };
}

describe("GestureStateMachine", () => {
  it("requires the score to stay above enter for debounceMs before activating", () => {
    const machine = new GestureStateMachine();
    const pinchHigh = scores({ pinch: 0.9 });

    expect(machine.update(pinchHigh, 0)).toHaveLength(0);
    expect(machine.getState().state).toBe("candidate");
    expect(machine.update(pinchHigh, 30)).toHaveLength(0);
    expect(machine.getState().state).toBe("candidate");

    const transitions = machine.update(pinchHigh, 70);
    expect(transitions).toHaveLength(1);
    expect(transitions[0].type).toBe("started");
    expect(transitions[0].gestureId).toBe("pinch");
    expect(machine.getState().state).toBe("active");
  });

  it("uses hysteresis: stays active above exit even after dropping below enter", () => {
    const machine = new GestureStateMachine();
    machine.update(scores({ pinch: 0.9 }), 0);
    machine.update(scores({ pinch: 0.9 }), 70);

    // Below enter (0.65) but above exit (0.45): must stay active, no completion.
    const held = machine.update(scores({ pinch: 0.55 }), 100);
    expect(held).toHaveLength(0);
    expect(machine.getState().state).toBe("active");

    const dropped = machine.update(scores({ pinch: 0.4 }), 130);
    expect(dropped).toHaveLength(1);
    expect(dropped[0].type).toBe("completed");
    expect(dropped[0].gestureId).toBe("pinch");
    expect(machine.getState().state).toBe("cooldown");
  });

  it("blocks re-activation during cooldown", () => {
    const machine = new GestureStateMachine(); // cooldownMs = 150
    machine.update(scores({ pinch: 0.9 }), 0);
    machine.update(scores({ pinch: 0.9 }), 70);
    machine.update(scores({ pinch: 0.1 }), 100); // completed → cooldown until 250
    expect(machine.getState().state).toBe("cooldown");

    // High score again at 150 ms: still in cooldown, no candidate yet.
    machine.update(scores({ pinch: 0.9 }), 150);
    expect(machine.getState().state).toBe("cooldown");

    // Cooldown ends at 250 ms; the next tick starts a fresh candidate.
    machine.update(scores({ pinch: 0.9 }), 250);
    expect(machine.getState().state).toBe("idle");
    machine.update(scores({ pinch: 0.9 }), 260);
    expect(machine.getState().state).toBe("candidate");
  });

  it("cancels on tracking loss and never emits completed", () => {
    const machine = new GestureStateMachine();
    machine.update(scores({ open_palm: 0.95 }), 0);
    machine.update(scores({ open_palm: 0.95 }), 70);
    expect(machine.getState().state).toBe("active");

    const cancelled = machine.cancel(120);
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].type).toBe("cancelled");
    expect(cancelled[0].gestureId).toBe("open_palm");
    expect(machine.getState().state).toBe("idle");
  });

  it("ignores brief candidate flicker below enter", () => {
    const machine = new GestureStateMachine();
    expect(machine.update(scores({ peace: 0.7 }), 0)).toHaveLength(0);
    expect(machine.getState().state).toBe("candidate");
    expect(machine.update(scores({ peace: 0.3 }), 20)).toHaveLength(0);
    expect(machine.getState().state).toBe("idle");
    expect(machine.getState().gestureId).toBeNull();
  });

  it("requires a competing pose to beat the active pose by the takeover margin", () => {
    const config = DEFAULT_GESTURE_CONFIG;
    const machine = new GestureStateMachine(config);
    machine.update(scores({ pinch: 0.7 }), 0);
    machine.update(scores({ pinch: 0.7 }), config.debounceMs);
    expect(machine.getState().gestureId).toBe("pinch");

    // Competitor below enter but higher than active: no takeover yet.
    const small = machine.update(scores({ pinch: 0.6, open_palm: 0.64 }), 120);
    expect(small).toHaveLength(0);
    expect(machine.getState().gestureId).toBe("pinch");

    // Competitor beats active by >= margin and is above enter: active completes.
    const takeover = machine.update(scores({ pinch: 0.6, open_palm: 0.72 }), 140);
    expect(takeover).toHaveLength(1);
    expect(takeover[0].type).toBe("completed");
    expect(takeover[0].gestureId).toBe("pinch");
    expect(machine.getState().state).toBe("candidate");
    expect(machine.getState().gestureId).toBe("open_palm");
  });
});
