import type { Vec3 } from "./types";

export interface OneEuroParams {
  /** Minimum cutoff frequency in Hz. Lower = smoother at rest. */
  minCutoff: number;
  /** Speed coefficient. Higher = less lag during fast motion. */
  beta: number;
  /** Derivative cutoff frequency in Hz. */
  dCutoff: number;
}

export const DEFAULT_SMOOTHING: OneEuroParams = {
  minCutoff: 1.2,
  beta: 0.03,
  dCutoff: 1.0,
};

class LowPass {
  private y: number | null = null;

  filter(x: number, alpha: number): number {
    if (this.y === null) {
      this.y = x;
      return x;
    }
    this.y = alpha * x + (1 - alpha) * this.y;
    return this.y;
  }

  reset(): void {
    this.y = null;
  }
}

/** Scalars — 1€ filter as described by Casiez, Roussel & Vogel (CHI 2012). */
export class OneEuroFilter {
  private prevX: number | null = null;
  private prevT = 0;
  private readonly dxFilter = new LowPass();
  private readonly xFilter = new LowPass();

  constructor(private params: OneEuroParams) {}

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  setParams(params: OneEuroParams): void {
    this.params = params;
  }

  filter(x: number, tSec: number): number {
    if (this.prevX === null) {
      this.prevX = x;
      this.prevT = tSec;
      return this.xFilter.filter(x, 1);
    }
    let dt = tSec - this.prevT;
    if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
    const dx = (x - this.prevX) / dt;
    const edx = this.dxFilter.filter(dx, OneEuroFilter.alpha(this.params.dCutoff, dt));
    const cutoff = this.params.minCutoff + this.params.beta * Math.abs(edx);
    const xHat = this.xFilter.filter(x, OneEuroFilter.alpha(cutoff, dt));
    this.prevX = x;
    this.prevT = tSec;
    return xHat;
  }

  reset(): void {
    this.prevX = null;
    this.prevT = 0;
    this.dxFilter.reset();
    this.xFilter.reset();
  }
}

/** Applies an independent 1€ filter per coordinate of a landmark array. */
export class Vec3OneEuroFilter {
  private readonly filters: OneEuroFilter[] = [];

  constructor(params: OneEuroParams, pointCount: number) {
    for (let i = 0; i < pointCount * 3; i += 1) {
      this.filters.push(new OneEuroFilter(params));
    }
  }

  setParams(params: OneEuroParams): void {
    for (const f of this.filters) f.setParams(params);
  }

  filterPoints(points: readonly Vec3[], tSec: number): Vec3[] {
    const out: Vec3[] = new Array(points.length);
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      const fx = this.filters[i * 3];
      const fy = this.filters[i * 3 + 1];
      const fz = this.filters[i * 3 + 2];
      if (fx && fy && fz) {
        out[i] = { x: fx.filter(p.x, tSec), y: fy.filter(p.y, tSec), z: fz.filter(p.z, tSec) };
      } else {
        out[i] = { x: p.x, y: p.y, z: p.z };
      }
    }
    return out;
  }

  reset(): void {
    for (const f of this.filters) f.reset();
  }
}
