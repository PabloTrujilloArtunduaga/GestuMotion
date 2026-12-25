/** Dwell activation limits from docs/ACCESSIBILITY.md (200–2000 ms). */
export const DWELL_MIN_MS = 200;
export const DWELL_MAX_MS = 2000;
export const DWELL_DEFAULT_MS = 800;

export function clampDwellMs(ms: number): number {
  if (!Number.isFinite(ms)) return DWELL_DEFAULT_MS;
  return Math.min(DWELL_MAX_MS, Math.max(DWELL_MIN_MS, Math.round(ms)));
}

export interface DwellUpdate {
  /** True while the pointer or cursor rests on an interactive target. */
  active: boolean;
  /** Linear fill from 0 to 1, ready for the SVG ring. */
  progress: number;
  /** True on the single frame where the target activates. */
  activated: boolean;
}

/**
 * Pure dwell state machine. Hold one target for `dwellMs` to activate it.
 * After activation, a cancel, or a manual click the target locks until the
 * pointer or cursor moves to a different target, so one dwell never fires twice.
 */
export class DwellTracker {
  private targetId: string | null = null;
  private startedAt: number | null = null;
  private locked = false;
  private dwellMs: number;

  constructor(dwellMs: number = DWELL_DEFAULT_MS) {
    this.dwellMs = clampDwellMs(dwellMs);
  }

  setDwellMs(dwellMs: number): void {
    this.dwellMs = clampDwellMs(dwellMs);
  }

  get currentTarget(): string | null {
    return this.targetId;
  }

  /** Cancels the current dwell (e.g. manual click) and locks the target. */
  cancel(): void {
    if (this.targetId !== null) this.locked = true;
    this.startedAt = null;
  }

  reset(): void {
    this.targetId = null;
    this.startedAt = null;
    this.locked = false;
  }

  update(targetId: string | null, nowMs: number): DwellUpdate {
    if (targetId !== this.targetId) {
      this.targetId = targetId;
      this.startedAt = targetId !== null ? nowMs : null;
      this.locked = false;
      return { active: targetId !== null, progress: 0, activated: false };
    }
    if (targetId === null) {
      this.startedAt = null;
      this.locked = false;
      return { active: false, progress: 0, activated: false };
    }
    if (this.locked || this.startedAt === null) {
      return { active: true, progress: 0, activated: false };
    }
    const elapsed = Math.max(0, nowMs - this.startedAt);
    if (elapsed >= this.dwellMs) {
      this.locked = true;
      return { active: true, progress: 1, activated: true };
    }
    return { active: true, progress: elapsed / this.dwellMs, activated: false };
  }
}
