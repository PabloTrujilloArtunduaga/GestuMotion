import type { Vec3 } from "./types";

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Linear map clamped to 0..1: value at `lo` → 0, value at `hi` → 1. */
export function remap01(v: number, lo: number, hi: number): number {
  if (hi === lo) return 0;
  return clamp01((v - lo) / (hi - lo));
}

export interface NormalizedHand {
  /** Wrist at origin, distances divided by palm scale. */
  points: Vec3[];
  /** Distance from wrist to middle MCP in the source coordinate space. */
  scale: number;
}

/**
 * Origin + scale invariance for a 21-point hand.
 * Origin = wrist (landmark 0); scale = wrist → middle MCP (landmark 9).
 */
export function normalizeHand(points: readonly Vec3[]): NormalizedHand {
  const origin = points[0] ?? { x: 0, y: 0, z: 0 };
  const middleMcp = points[9] ?? { x: 0, y: 0, z: 0 };
  const scale = Math.max(distance(origin, middleMcp), 1e-6);
  const normalized: Vec3[] = points.map((p) => ({
    x: (p.x - origin.x) / scale,
    y: (p.y - origin.y) / scale,
    z: (p.z - origin.z) / scale,
  }));
  return { points: normalized, scale };
}

/** Mirrors an image-normalized point when preview mirroring is enabled. */
export function mirrorPoint(p: Vec3): Vec3 {
  return { x: 1 - p.x, y: p.y, z: p.z };
}
