import { clamp01, remap01 } from "./normalize";
import type { DynamicHandGestureId, TwoHandGestureId } from "./types";

export interface MotionConfig {
  /** Circular ring buffer capacity per hand. */
  maxSamples: number;
  /** Window for circle accumulation (one slow circle fits comfortably). */
  circleWindowMs: number;
  /** Window for swipe displacement / straightness. */
  swipeWindowMs: number;
  /** Window for push/pull palm-span change. */
  pushPullWindowMs: number;
  swipeDistance: number;
  swipeFullDistance: number;
  swipeMinStraightness: number;
  swipeMinAxisAlignment: number;
  circleMinDegrees: number;
  circleFullDegrees: number;
  circleMinRadius: number;
  circleMaxRadius: number;
  pushPullMinRelative: number;
  pushPullFullRelative: number;
}

export const DEFAULT_MOTION_CONFIG: MotionConfig = {
  maxSamples: 60,
  circleWindowMs: 1500,
  swipeWindowMs: 350,
  pushPullWindowMs: 500,
  swipeDistance: 0.16,
  swipeFullDistance: 0.24,
  swipeMinStraightness: 0.72,
  swipeMinAxisAlignment: 0.7,
  circleMinDegrees: 170,
  circleFullDegrees: 330,
  circleMinRadius: 0.03,
  circleMaxRadius: 0.4,
  pushPullMinRelative: 0.12,
  pushPullFullRelative: 0.3,
};

export interface MotionSample {
  t: number;
  x: number;
  y: number;
  z: number;
  span: number;
}

const DEG = 180 / Math.PI;

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function average(points: readonly MotionSample[], key: "x" | "y" | "span"): number {
  let sum = 0;
  for (const p of points) sum += p[key];
  return points.length ? sum / points.length : 0;
}

function zeroHandMotions(): Record<DynamicHandGestureId, number> {
  return {
    swipe_left: 0,
    swipe_right: 0,
    swipe_up: 0,
    swipe_down: 0,
    push: 0,
    pull: 0,
    circle_cw: 0,
    circle_ccw: 0,
  };
}

/**
 * Sliding-window trajectory analysis for one hand.
 * Input coordinates are in interaction space (x increases to the user's right,
 * y increases downward), so swipe_left/right and circle_cw/ccw match the preview.
 */
export class MotionTracker {
  private readonly samples: MotionSample[] = [];

  constructor(private readonly config: MotionConfig = DEFAULT_MOTION_CONFIG) {}

  reset(): void {
    this.samples.length = 0;
  }

  addSample(x: number, y: number, z: number, span: number, t: number): void {
    const last = this.samples[this.samples.length - 1];
    if (last && t < last.t) this.samples.length = 0;
    this.samples.push({ t, x, y, z, span });
    if (this.samples.length > this.config.maxSamples) this.samples.shift();
    while (
      this.samples.length > 0 &&
      this.samples[this.samples.length - 1].t - this.samples[0].t > this.config.circleWindowMs
    ) {
      this.samples.shift();
    }
  }

  private window(ms: number): MotionSample[] {
    const last = this.samples[this.samples.length - 1];
    if (!last) return [];
    const cutoff = last.t - ms;
    const startIndex = this.samples.findIndex((s) => s.t >= cutoff);
    return startIndex < 0 ? [] : this.samples.slice(startIndex);
  }

  score(): Record<DynamicHandGestureId, number> {
    const out = zeroHandMotions();
    if (this.samples.length < 3) return out;

    this.scoreSwipe(out);
    this.scorePushPull(out);
    this.scoreCircle(out);
    return out;
  }

  private scoreSwipe(out: Record<DynamicHandGestureId, number>): void {
    const cfg = this.config;
    const win = this.window(cfg.swipeWindowMs);
    if (win.length < 3) return;
    const first = win[0];
    const last = win[win.length - 1];
    const dt = (last.t - first.t) / 1000;
    if (dt <= 0.02) return;

    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const distance = Math.hypot(dx, dy);
    if (distance < cfg.swipeDistance) return;

    let path = 0;
    for (let i = 1; i < win.length; i += 1) {
      path += Math.hypot(win[i].x - win[i - 1].x, win[i].y - win[i - 1].y);
    }
    if (path < 1e-6) return;
    const straightness = distance / path;
    if (straightness < cfg.swipeMinStraightness) return;

    const maxAxis = Math.max(Math.abs(dx), Math.abs(dy));
    const alignment = maxAxis / distance;
    if (alignment < cfg.swipeMinAxisAlignment) return;

    const strength = remap01(distance, cfg.swipeDistance, cfg.swipeFullDistance);
    const straightScore = remap01(straightness, cfg.swipeMinStraightness, 0.84);
    const alignScore = remap01(alignment, cfg.swipeMinAxisAlignment, 0.8);
    const score = clamp01(strength * straightScore * alignScore);
    if (score <= 0) return;

    let direction: DynamicHandGestureId;
    if (Math.abs(dx) >= Math.abs(dy)) {
      direction = dx > 0 ? "swipe_right" : "swipe_left";
    } else {
      direction = dy > 0 ? "swipe_down" : "swipe_up";
    }
    out[direction] = Math.max(out[direction], score);
  }

  private scorePushPull(out: Record<DynamicHandGestureId, number>): void {
    const cfg = this.config;
    const win = this.window(cfg.pushPullWindowMs);
    if (win.length < 4) return;
    const past = average(win.slice(0, 3), "span");
    const recent = average(win.slice(win.length - 3), "span");
    if (past < 1e-4) return;
    const relative = (recent - past) / past;
    out.push = clamp01(remap01(relative, cfg.pushPullMinRelative, cfg.pushPullFullRelative));
    out.pull = clamp01(remap01(-relative, cfg.pushPullMinRelative, cfg.pushPullFullRelative));
  }

  private scoreCircle(out: Record<DynamicHandGestureId, number>): void {
    const cfg = this.config;
    const win = this.window(cfg.circleWindowMs);
    if (win.length < 6) return;

    const cx = average(win, "x");
    const cy = average(win, "y");
    let radiusSum = 0;
    let radiusMax = 0;
    for (const p of win) {
      const r = Math.hypot(p.x - cx, p.y - cy);
      radiusSum += r;
      radiusMax = Math.max(radiusMax, r);
    }
    const meanRadius = radiusSum / win.length;
    if (meanRadius < cfg.circleMinRadius || radiusMax > cfg.circleMaxRadius) return;

    let totalSigned = 0;
    let totalAbs = 0;
    let prevAngle = Math.atan2(win[0].y - cy, win[0].x - cx);
    for (let i = 1; i < win.length; i += 1) {
      const angle = Math.atan2(win[i].y - cy, win[i].x - cx);
      let delta = angle - prevAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      totalSigned += delta;
      totalAbs += Math.abs(delta);
      prevAngle = angle;
    }
    if (totalAbs < 1e-6) return;

    const sweepDeg = Math.abs(totalSigned) * DEG;
    if (sweepDeg < cfg.circleMinDegrees) return;
    const consistency = Math.abs(totalSigned) / totalAbs;
    if (consistency < 0.86) return;

    // In screen space (y down), a positive atan2 delta is clockwise.
    const score = clamp01(
      remap01(sweepDeg, cfg.circleMinDegrees, cfg.circleFullDegrees) *
        remap01(consistency, 0.86, 0.98) *
        remap01(meanRadius, cfg.circleMinRadius, cfg.circleMinRadius * 2),
    );
    if (score <= 0) return;
    const id: DynamicHandGestureId = totalSigned > 0 ? "circle_cw" : "circle_ccw";
    out[id] = Math.max(out[id], score);
  }
}

/* ---------- Two-hand spread / pinch ---------- */

export interface TwoHandMotionConfig {
  maxSamples: number;
  windowMs: number;
  minRelativeChange: number;
  fullRelativeChange: number;
  minAbsoluteChange: number;
}

export const DEFAULT_TWO_HAND_MOTION_CONFIG: TwoHandMotionConfig = {
  maxSamples: 60,
  windowMs: 450,
  minRelativeChange: 0.12,
  fullRelativeChange: 0.3,
  minAbsoluteChange: 0.03,
};

interface DistanceSample {
  t: number;
  distance: number;
}

/**
 * Tracks the distance between the two palm centers and detects spreading
 * (distance grows) or pinching (distance shrinks) over a sliding window.
 */
export class TwoHandMotionTracker {
  private readonly samples: DistanceSample[] = [];

  constructor(private readonly config: TwoHandMotionConfig = DEFAULT_TWO_HAND_MOTION_CONFIG) {}

  reset(): void {
    this.samples.length = 0;
  }

  addSample(distance: number, t: number): void {
    const last = this.samples[this.samples.length - 1];
    if (last && t < last.t) this.samples.length = 0;
    this.samples.push({ t, distance });
    if (this.samples.length > this.config.maxSamples) this.samples.shift();
    while (
      this.samples.length > 0 &&
      this.samples[this.samples.length - 1].t - this.samples[0].t > this.config.windowMs * 2
    ) {
      this.samples.shift();
    }
  }

  score(): Record<TwoHandGestureId, number> {
    const out: Record<TwoHandGestureId, number> = { two_hand_spread: 0, two_hand_pinch: 0 };
    const cfg = this.config;
    const last = this.samples[this.samples.length - 1];
    if (!last || this.samples.length < 4) return out;
    const cutoff = last.t - cfg.windowMs;
    const win = this.samples.filter((s) => s.t >= cutoff);
    if (win.length < 4) return out;

    const past = mean(win.slice(0, 3).map((s) => s.distance));
    const recent = mean(win.slice(win.length - 3).map((s) => s.distance));
    if (past < 1e-4) return out;

    const absolute = recent - past;
    const relative = absolute / past;
    const gate = remap01(Math.abs(absolute), cfg.minAbsoluteChange, cfg.minAbsoluteChange * 1.5);
    const spread = remap01(relative, cfg.minRelativeChange, cfg.fullRelativeChange);
    const pinch = remap01(-relative, cfg.minRelativeChange, cfg.fullRelativeChange);
    out.two_hand_spread = clamp01(spread * gate);
    out.two_hand_pinch = clamp01(pinch * gate);
    return out;
  }
}
