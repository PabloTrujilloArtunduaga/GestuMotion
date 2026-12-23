import { describe, expect, it } from "vitest";
import { InFlightGate } from "./gate";

describe("InFlightGate (single-slot backpressure)", () => {
  it("allows exactly one frame in flight", () => {
    const gate = new InFlightGate();
    expect(gate.isInFlight).toBe(false);
    expect(gate.tryEnter()).toBe(true);
    expect(gate.isInFlight).toBe(true);
    expect(gate.tryEnter()).toBe(false);
    expect(gate.tryEnter()).toBe(false);
  });

  it("accepts a new frame after the previous result arrives", () => {
    const gate = new InFlightGate();
    expect(gate.tryEnter()).toBe(true);
    gate.leave();
    expect(gate.isInFlight).toBe(false);
    expect(gate.tryEnter()).toBe(true);
  });

  it("reset frees the slot after a worker crash", () => {
    const gate = new InFlightGate();
    gate.tryEnter();
    gate.reset();
    expect(gate.isInFlight).toBe(false);
  });
});
