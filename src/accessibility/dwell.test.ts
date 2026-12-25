import { describe, expect, it } from "vitest";
import { clampDwellMs, DWELL_MAX_MS, DWELL_MIN_MS, DwellTracker } from "./dwell";

describe("clampDwellMs", () => {
  it("keeps values inside 200–2000 ms", () => {
    expect(clampDwellMs(50)).toBe(DWELL_MIN_MS);
    expect(clampDwellMs(5000)).toBe(DWELL_MAX_MS);
    expect(clampDwellMs(750)).toBe(750);
    expect(clampDwellMs(Number.NaN)).toBe(800);
  });
});

describe("DwellTracker", () => {
  it("fills linearly and activates once after dwellMs", () => {
    const tracker = new DwellTracker(1000);
    expect(tracker.update("a", 0)).toMatchObject({ active: true, progress: 0, activated: false });
    expect(tracker.update("a", 250).progress).toBeCloseTo(0.25);
    expect(tracker.update("a", 500).progress).toBeCloseTo(0.5);
    expect(tracker.update("a", 999).activated).toBe(false);
    expect(tracker.update("a", 1000)).toMatchObject({ progress: 1, activated: true });
    // Locked after activation: no second activation on the same target.
    expect(tracker.update("a", 4000)).toMatchObject({ progress: 0, activated: false });
  });

  it("restarts when the target changes and when the pointer leaves", () => {
    const tracker = new DwellTracker(400);
    tracker.update("a", 0);
    expect(tracker.update("a", 300).progress).toBeCloseTo(0.75);
    expect(tracker.update("b", 500)).toMatchObject({ progress: 0, activated: false });
    expect(tracker.update("b", 700).progress).toBeCloseTo(0.5);
    expect(tracker.update("b", 900)).toMatchObject({ progress: 1, activated: true });
    expect(tracker.update(null, 1000)).toMatchObject({ active: false, progress: 0 });
    expect(tracker.update("b", 1100)).toMatchObject({ progress: 0, activated: false });
  });

  it("supports the 200 ms minimum and 2000 ms maximum", () => {
    const fast = new DwellTracker(DWELL_MIN_MS);
    fast.update("x", 0);
    expect(fast.update("x", 199).activated).toBe(false);
    expect(fast.update("x", 200).activated).toBe(true);

    const slow = new DwellTracker(DWELL_MAX_MS);
    slow.update("y", 0);
    expect(slow.update("y", 1999).activated).toBe(false);
    expect(slow.update("y", 2000).activated).toBe(true);
  });

  it("cancel locks the current target until it changes", () => {
    const tracker = new DwellTracker(300);
    tracker.update("a", 0);
    tracker.update("a", 200);
    tracker.cancel();
    expect(tracker.update("a", 400)).toMatchObject({ progress: 0, activated: false });
    expect(tracker.update("a", 900)).toMatchObject({ progress: 0, activated: false });
    expect(tracker.update("b", 950)).toMatchObject({ progress: 0, activated: false });
    expect(tracker.update("b", 1250).activated).toBe(true);
  });

  it("applies a new dwell time mid-dwell", () => {
    const tracker = new DwellTracker(1000);
    tracker.update("a", 0);
    tracker.setDwellMs(200);
    expect(tracker.update("a", 200).activated).toBe(true);
  });
});
