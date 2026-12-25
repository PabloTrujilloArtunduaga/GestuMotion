import type { HeadAngles } from "../gesture/types";

export interface HeadCursorOptions {
  /** Angles inside the dead zone keep the cursor centered. */
  deadZoneDeg?: number;
  /** Yaw past the dead zone that reaches the screen edge. */
  yawRangeDeg?: number;
  /** Pitch past the dead zone that reaches the screen edge. */
  pitchRangeDeg?: number;
  /** Multiplier above 1 increases cursor travel speed. */
  sensitivity?: number;
}

export const HEAD_CURSOR_DEFAULTS = {
  deadZoneDeg: 5,
  yawRangeDeg: 20,
  pitchRangeDeg: 15,
  sensitivity: 1,
} as const;

export interface CursorPoint {
  /** Normalized viewport position, 0..1. */
  x: number;
  y: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function axis(degrees: number, deadZoneDeg: number, rangeDeg: number): number {
  const magnitude = Math.abs(degrees);
  if (magnitude <= deadZoneDeg) return 0;
  const travel = clamp01((magnitude - deadZoneDeg) / Math.max(0.001, rangeDeg));
  return Math.sign(degrees) * travel;
}

/**
 * Maps calibrated head angles (preview space: +yaw = right, +pitch = down)
 * to a normalized cursor position. The center is (0.5, 0.5).
 */
export function headAnglesToCursor(
  angles: HeadAngles | null | undefined,
  options: HeadCursorOptions = {},
): CursorPoint {
  const deadZoneDeg = options.deadZoneDeg ?? HEAD_CURSOR_DEFAULTS.deadZoneDeg;
  const yawRangeDeg = options.yawRangeDeg ?? HEAD_CURSOR_DEFAULTS.yawRangeDeg;
  const pitchRangeDeg = options.pitchRangeDeg ?? HEAD_CURSOR_DEFAULTS.pitchRangeDeg;
  const sensitivity = Math.max(0.1, options.sensitivity ?? HEAD_CURSOR_DEFAULTS.sensitivity);
  if (!angles) return { x: 0.5, y: 0.5 };
  const dx = axis(angles.yaw, deadZoneDeg, yawRangeDeg) * 0.45 * sensitivity;
  const dy = axis(angles.pitch, deadZoneDeg, pitchRangeDeg) * 0.45 * sensitivity;
  return { x: clamp01(0.5 + dx), y: clamp01(0.5 + dy) };
}

/** Maps a raw hand landmark (image-normalized) to a viewport cursor point. */
export function handPointToCursor(
  point: { x: number; y: number } | null | undefined,
  mirrored: boolean,
): CursorPoint | null {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  return {
    x: clamp01(mirrored ? 1 - point.x : point.x),
    y: clamp01(point.y),
  };
}
