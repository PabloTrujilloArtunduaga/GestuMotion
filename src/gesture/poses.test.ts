import { describe, expect, it } from "vitest";
import { scoreHandPoses } from "./poses";
import type { HandFeatures } from "./types";

function features(partial: {
  thumb?: number;
  index?: number;
  middle?: number;
  ring?: number;
  pinky?: number;
  pinchDistance?: number;
  thumbVertical?: number;
}): HandFeatures {
  const thumb = partial.thumb ?? 0;
  const index = partial.index ?? 0;
  const middle = partial.middle ?? 0;
  const ring = partial.ring ?? 0;
  const pinky = partial.pinky ?? 0;
  const pinchDistance = partial.pinchDistance ?? 1.0;
  const pinchScore = Math.max(0, Math.min(1, (0.75 - pinchDistance) / 0.5));
  return {
    extension: { thumb, index, middle, ring, pinky },
    pinchDistance,
    pinchScore,
    thumbVertical: partial.thumbVertical ?? 0,
  };
}

function top(score: Record<string, number>): string {
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
}

describe("scoreHandPoses", () => {
  it("scores open_palm when all five fingers are extended", () => {
    const s = scoreHandPoses(features({ thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1 }));
    expect(top(s)).toBe("open_palm");
    expect(s.open_palm).toBeGreaterThanOrEqual(0.65);
  });

  it("scores closed_fist when all four fingers are curled", () => {
    const s = scoreHandPoses(features({ thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 }));
    expect(top(s)).toBe("closed_fist");
    expect(s.closed_fist).toBeGreaterThanOrEqual(0.65);
  });

  it("scores index_point with only the index extended and no pinch", () => {
    const s = scoreHandPoses(
      features({ thumb: 0.3, index: 1, middle: 0, ring: 0, pinky: 0, pinchDistance: 1.0 }),
    );
    expect(top(s)).toBe("index_point");
    expect(s.index_point).toBeGreaterThanOrEqual(0.65);
    expect(s.closed_fist).toBeLessThan(0.5);
  });

  it("scores pinch when thumb and index tips are close", () => {
    const s = scoreHandPoses(
      features({ thumb: 0.6, index: 0.8, middle: 0.2, ring: 0, pinky: 0, pinchDistance: 0.22 }),
    );
    expect(top(s)).toBe("pinch");
    expect(s.pinch).toBeGreaterThanOrEqual(0.65);
    // Pointing must be suppressed while pinching.
    expect(s.index_point).toBeLessThan(0.65);
  });

  it("scores peace when index and middle are extended and ring/pinky curled", () => {
    const s = scoreHandPoses(
      features({ thumb: 0.2, index: 1, middle: 1, ring: 0, pinky: 0, pinchDistance: 1.1 }),
    );
    expect(top(s)).toBe("peace");
    expect(s.peace).toBeGreaterThanOrEqual(0.65);
  });

  it("scores thumb_up and thumb_down by vertical thumb direction", () => {
    const up = scoreHandPoses(
      features({ thumb: 1, index: 0, middle: 0, ring: 0, pinky: 0, pinchDistance: 1.2, thumbVertical: 0.9 }),
    );
    expect(top(up)).toBe("thumb_up");
    expect(up.thumb_up).toBeGreaterThanOrEqual(0.65);

    const down = scoreHandPoses(
      features({ thumb: 1, index: 0, middle: 0, ring: 0, pinky: 0, pinchDistance: 1.2, thumbVertical: -0.6 }),
    );
    expect(top(down)).toBe("thumb_down");
    expect(down.thumb_down).toBeGreaterThanOrEqual(0.65);
  });
});
