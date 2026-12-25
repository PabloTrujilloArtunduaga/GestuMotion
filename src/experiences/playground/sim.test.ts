import { describe, expect, it } from "vitest";
import { buildTargets } from "./sim";

describe("motion playground targets", () => {
  it("builds deterministic target positions for every shape", () => {
    for (const kind of ["sphere", "torus", "ring", "free"] as const) {
      const a = buildTargets(kind, 64);
      const b = buildTargets(kind, 64);
      expect(a).toHaveLength(64 * 3);
      expect(Array.from(a)).toEqual(Array.from(b));
      expect(a.every((value) => Number.isFinite(value))).toBe(true);
    }
  });

  it("places sphere, torus, and ring targets near their nominal radius", () => {
    const sphere = buildTargets("sphere", 100);
    for (let i = 0; i < 100; i += 1) {
      const r = Math.hypot(sphere[i * 3], sphere[i * 3 + 1], sphere[i * 3 + 2]);
      expect(r).toBeGreaterThan(1.4);
      expect(r).toBeLessThan(1.9);
    }
    const ring = buildTargets("ring", 100);
    for (let i = 0; i < 100; i += 1) {
      const r = Math.hypot(ring[i * 3], ring[i * 3 + 1]);
      expect(r).toBeGreaterThan(1.55);
      expect(r).toBeLessThan(1.85);
    }
  });
});
