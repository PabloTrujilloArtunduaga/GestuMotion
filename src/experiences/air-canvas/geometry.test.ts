import { describe, expect, it } from "vitest";
import { catmullRom, clamp01, shouldAppendPoint } from "./geometry";

describe("air canvas geometry", () => {
  it("rejects points closer than the minimum distance", () => {
    const last = { x: 0.5, y: 0.5 };
    expect(shouldAppendPoint(last, { x: 0.501, y: 0.5 })).toBe(false);
    expect(shouldAppendPoint(last, { x: 0.52, y: 0.5 })).toBe(true);
    expect(shouldAppendPoint(undefined, { x: 0.1, y: 0.1 })).toBe(true);
  });

  it("returns short strokes unchanged", () => {
    expect(catmullRom([])).toEqual([]);
    expect(catmullRom([{ x: 0.1, y: 0.2 }])).toEqual([{ x: 0.1, y: 0.2 }]);
    const two = [
      { x: 0.1, y: 0.2 },
      { x: 0.8, y: 0.9 },
    ];
    expect(catmullRom(two)).toEqual(two);
  });

  it("samples a smooth curve through the control points", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 0 },
    ];
    const sampled = catmullRom(points, 4);
    // Two segments * 4 samples + final endpoint.
    expect(sampled).toHaveLength(9);
    expect(sampled[0]).toEqual({ x: 0, y: 0 });
    expect(sampled[4].x).toBeCloseTo(0.5);
    expect(sampled[4].y).toBeCloseTo(0.5);
    expect(sampled[sampled.length - 1]).toEqual({ x: 1, y: 0 });
    // Curve is symmetric around the middle control point.
    for (let i = 1; i < 4; i += 1) {
      expect(sampled[i].x + sampled[8 - i].x).toBeCloseTo(1, 5);
      expect(sampled[i].y).toBeCloseTo(sampled[8 - i].y, 5);
    }
  });

  it("clamps coordinates to 0..1", () => {
    expect(clamp01(-2)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(3)).toBe(1);
  });
});
