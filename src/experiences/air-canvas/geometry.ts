/** Normalized stroke geometry for Air Canvas. Pure math, no DOM. */

export interface Point {
  x: number;
  y: number;
}

export interface StrokeStyle {
  color: string;
  size: number;
  opacity: number;
}

export interface Stroke extends StrokeStyle {
  points: Point[];
}

/** Minimum distance between stored points (in normalized 0..1 units). */
export const MIN_POINT_DISTANCE = 0.0025;

export function shouldAppendPoint(last: Point | undefined, next: Point, minDistance = MIN_POINT_DISTANCE): boolean {
  if (!last) return true;
  const dx = next.x - last.x;
  const dy = next.y - last.y;
  return dx * dx + dy * dy >= minDistance * minDistance;
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Samples a centripetal-ish Catmull-Rom spline through `points`.
 * Two points draw a straight segment; one point returns itself.
 */
export function catmullRom(points: readonly Point[], samplesPerSegment = 8): Point[] {
  if (points.length < 2) return [...points];
  if (points.length === 2) return [points[0], points[1]];

  const out: Point[] = [];
  const last = points.length - 1;
  for (let i = 0; i < last; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(last, i + 2)];
    for (let s = 0; s < samplesPerSegment; s += 1) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(points[last]);
  return out;
}
