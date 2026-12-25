import { describe, expect, it } from "vitest";
import { handPointToCursor, headAnglesToCursor } from "./headCursor";

describe("headAnglesToCursor", () => {
  it("returns the center for a neutral or missing pose", () => {
    expect(headAnglesToCursor({ yaw: 0, pitch: 0, roll: 0 })).toEqual({ x: 0.5, y: 0.5 });
    expect(headAnglesToCursor({ yaw: 3, pitch: -4, roll: 20 })).toEqual({ x: 0.5, y: 0.5 });
    expect(headAnglesToCursor(null)).toEqual({ x: 0.5, y: 0.5 });
  });

  it("moves right with positive yaw and down with positive pitch", () => {
    const right = headAnglesToCursor({ yaw: 25, pitch: 0, roll: 0 });
    expect(right.x).toBeGreaterThan(0.5);
    expect(right.y).toBeCloseTo(0.5);
    const left = headAnglesToCursor({ yaw: -25, pitch: 0, roll: 0 });
    expect(left.x).toBeLessThan(0.5);
    expect(left.x).toBeCloseTo(1 - right.x);
    const down = headAnglesToCursor({ yaw: 0, pitch: 20, roll: 0 });
    expect(down.y).toBeGreaterThan(0.5);
    const up = headAnglesToCursor({ yaw: 0, pitch: -20, roll: 0 });
    expect(up.y).toBeLessThan(0.5);
  });

  it("clamps to the viewport and responds to sensitivity", () => {
    const bottomRight = headAnglesToCursor({ yaw: 90, pitch: 90, roll: 0 });
    expect(bottomRight.x).toBeCloseTo(0.95);
    expect(bottomRight.y).toBeCloseTo(0.95);
    const topLeft = headAnglesToCursor({ yaw: -90, pitch: -90, roll: 0 });
    expect(topLeft.x).toBeCloseTo(0.05);
    expect(topLeft.y).toBeCloseTo(0.05);
    const normal = headAnglesToCursor({ yaw: 15, pitch: 0, roll: 0 });
    const faster = headAnglesToCursor({ yaw: 15, pitch: 0, roll: 0 }, { sensitivity: 1.5 });
    expect(faster.x).toBeGreaterThan(normal.x);
  });
});

describe("handPointToCursor", () => {
  it("mirrors the x axis and clamps", () => {
    expect(handPointToCursor({ x: 0.25, y: 0.75 }, false)).toEqual({ x: 0.25, y: 0.75 });
    expect(handPointToCursor({ x: 0.25, y: 0.75 }, true)).toEqual({ x: 0.75, y: 0.75 });
    expect(handPointToCursor({ x: 1.4, y: -0.2 }, false)).toEqual({ x: 1, y: 0 });
    expect(handPointToCursor(null, true)).toBeNull();
  });
});
