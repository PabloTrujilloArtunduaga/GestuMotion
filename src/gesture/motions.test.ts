import { describe, expect, it } from "vitest";
import { MotionTracker, TwoHandMotionTracker } from "./motions";

function feedLine(tracker: MotionTracker, from: [number, number], to: [number, number], frames = 10) {
  const step = 1000 / 30;
  for (let i = 0; i <= frames; i += 1) {
    const u = i / frames;
    tracker.addSample(from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, 0, 0.15, i * step);
  }
}

describe("MotionTracker", () => {
  it("returns zero scores for a stationary hand", () => {
    const tracker = new MotionTracker();
    for (let i = 0; i < 30; i += 1) tracker.addSample(0.5, 0.5, 0, 0.15, i * 33.3);
    const scores = tracker.score();
    for (const value of Object.values(scores)) expect(value).toBe(0);
  });

  it("detects a fast swipe left", () => {
    const tracker = new MotionTracker();
    feedLine(tracker, [0.7, 0.45], [0.3, 0.45]);
    const scores = tracker.score();
    expect(scores.swipe_left).toBeGreaterThanOrEqual(0.65);
    expect(scores.swipe_right).toBe(0);
  });

  it("detects a fast swipe right, up, and down", () => {
    const right = new MotionTracker();
    feedLine(right, [0.3, 0.45], [0.7, 0.45]);
    expect(right.score().swipe_right).toBeGreaterThanOrEqual(0.65);

    const up = new MotionTracker();
    feedLine(up, [0.5, 0.7], [0.5, 0.3]);
    expect(up.score().swipe_up).toBeGreaterThanOrEqual(0.65);

    const down = new MotionTracker();
    feedLine(down, [0.5, 0.3], [0.5, 0.7]);
    expect(down.score().swipe_down).toBeGreaterThanOrEqual(0.65);
  });

  it("rejects a wandering path that is not a straight swipe", () => {
    const tracker = new MotionTracker();
    for (let i = 0; i <= 10; i += 1) {
      const u = i / 10;
      const y = 0.45 + (i % 2 === 0 ? -0.1 : 0.1);
      tracker.addSample(0.7 - 0.4 * u, y, 0, 0.15, i * 33.3);
    }
    const scores = tracker.score();
    expect(scores.swipe_left).toBe(0);
    expect(scores.swipe_right).toBe(0);
  });

  it("detects clockwise and counter-clockwise circles", () => {
    const cw = new MotionTracker();
    const ccw = new MotionTracker();
    const frames = 24;
    for (let i = 0; i <= frames; i += 1) {
      const angle = (i / frames) * Math.PI * 2;
      const x = 0.5 + 0.12 * Math.cos(angle);
      const y = 0.48 + 0.12 * Math.sin(angle);
      cw.addSample(x, y, 0, 0.15, i * (1000 / 30));
      ccw.addSample(x, 0.96 - y, 0, 0.15, i * (1000 / 30));
    }
    const cwScores = cw.score();
    expect(cwScores.circle_cw).toBeGreaterThanOrEqual(0.65);
    expect(cwScores.circle_ccw).toBe(0);

    const ccwScores = ccw.score();
    expect(ccwScores.circle_ccw).toBeGreaterThanOrEqual(0.65);
    expect(ccwScores.circle_cw).toBe(0);
  });

  it("detects push (palm span grows) and pull (palm span shrinks)", () => {
    const push = new MotionTracker();
    const pull = new MotionTracker();
    for (let i = 0; i <= 15; i += 1) {
      const u = i / 15;
      const t = i * (1000 / 30);
      push.addSample(0.5, 0.5, 0, 0.1 + 0.06 * u, t);
      pull.addSample(0.5, 0.5, 0, 0.16 - 0.06 * u, t);
    }
    expect(push.score().push).toBeGreaterThanOrEqual(0.65);
    expect(push.score().pull).toBe(0);
    expect(pull.score().pull).toBeGreaterThanOrEqual(0.65);
    expect(pull.score().push).toBe(0);
  });

  it("resets its ring buffer", () => {
    const tracker = new MotionTracker();
    feedLine(tracker, [0.7, 0.45], [0.3, 0.45]);
    tracker.reset();
    expect(tracker.score()).toEqual({
      swipe_left: 0,
      swipe_right: 0,
      swipe_up: 0,
      swipe_down: 0,
      push: 0,
      pull: 0,
      circle_cw: 0,
      circle_ccw: 0,
    });
  });
});

describe("TwoHandMotionTracker", () => {
  const feed = (tracker: TwoHandMotionTracker, from: number, to: number, frames = 12) => {
    for (let i = 0; i <= frames; i += 1) {
      const u = i / frames;
      tracker.addSample(from + (to - from) * u, i * (1000 / 30));
    }
  };

  it("detects two-hand spread", () => {
    const tracker = new TwoHandMotionTracker();
    feed(tracker, 0.15, 0.4);
    const scores = tracker.score();
    expect(scores.two_hand_spread).toBeGreaterThanOrEqual(0.65);
    expect(scores.two_hand_pinch).toBe(0);
  });

  it("detects two-hand pinch", () => {
    const tracker = new TwoHandMotionTracker();
    feed(tracker, 0.4, 0.15);
    const scores = tracker.score();
    expect(scores.two_hand_pinch).toBeGreaterThanOrEqual(0.65);
    expect(scores.two_hand_spread).toBe(0);
  });

  it("ignores small distance changes and stationary hands", () => {
    const tracker = new TwoHandMotionTracker();
    feed(tracker, 0.3, 0.32);
    const scores = tracker.score();
    expect(scores.two_hand_spread).toBe(0);
    expect(scores.two_hand_pinch).toBe(0);
  });
});
