import { describe, expect, it } from "vitest";
import { DEFAULT_SMOOTHING, OneEuroFilter, Vec3OneEuroFilter } from "./oneEuro";

describe("OneEuroFilter", () => {
  it("reduces jitter on a stationary noisy signal", () => {
    const filter = new OneEuroFilter(DEFAULT_SMOOTHING);
    let out: number;
    const raw: number[] = [];
    const filtered: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      const noise = i % 2 === 0 ? 0.4 : -0.4;
      const x = 0.5 + noise;
      raw.push(x);
      out = filter.filter(x, i / 60);
      filtered.push(out);
    }
    const variance = (values: number[]) => {
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      return values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
    };
    const rawVar = variance(raw.slice(10));
    const filteredVar = variance(filtered.slice(10));
    expect(filteredVar).toBeLessThan(rawVar);
    expect(Math.abs(filtered[filtered.length - 1] - 0.5)).toBeLessThan(0.2);
  });

  it("tracks a smooth fast motion with low lag", () => {
    const filter = new OneEuroFilter(DEFAULT_SMOOTHING);
    let value = 0;
    for (let i = 0; i < 30; i += 1) {
      value += 0.02;
      filter.filter(value, i / 60);
    }
    const estimate = filter.filter(value, 30 / 60);
    // Adaptive smoothing keeps lag bounded on a continuous fast ramp.
    expect(Math.abs(estimate - value)).toBeLessThan(0.2);
  });

  it("handles duplicate timestamps without producing NaN", () => {
    const filter = new OneEuroFilter(DEFAULT_SMOOTHING);
    filter.filter(0.2, 1.0);
    const out = filter.filter(0.3, 1.0);
    expect(Number.isFinite(out)).toBe(true);
  });

  it("filters a landmark array and resets cleanly", () => {
    const vectorFilter = new Vec3OneEuroFilter(DEFAULT_SMOOTHING, 21);
    const points = Array.from({ length: 21 }, (_, i) => ({ x: i / 21, y: 0.5, z: 0 }));
    const first = vectorFilter.filterPoints(points, 1);
    expect(first).toHaveLength(21);
    expect(first[0]).toEqual(points[0]);
    vectorFilter.reset();
    const afterReset = vectorFilter.filterPoints(points.map((p) => ({ ...p, x: p.x + 0.1 })), 2);
    expect(afterReset[0].x).toBeCloseTo(points[0].x + 0.1, 6);
  });
});
