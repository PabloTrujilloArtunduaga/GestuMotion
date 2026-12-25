export type TimerHandle = ReturnType<typeof setTimeout>;

export interface IdleUnloaderTimers {
  set: (callback: () => void, ms: number) => TimerHandle;
  clear: (handle: TimerHandle) => void;
}

const defaultTimers: IdleUnloaderTimers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle),
};

/**
 * Calls `onIdle` once after `graceMs` with no `touch()`. Used by the vision
 * worker to close optional Face/Pose landmarkers after an idle grace period.
 */
export class IdleUnloader {
  private handle: TimerHandle | null = null;
  private stopped = false;

  constructor(
    private readonly onIdle: () => void,
    private readonly graceMs: number,
    private readonly timers: IdleUnloaderTimers = defaultTimers,
  ) {}

  /** Marks the model as in use and restarts the grace countdown. */
  touch(): void {
    if (this.stopped) return;
    if (this.handle !== null) this.timers.clear(this.handle);
    this.handle = this.timers.set(() => {
      this.handle = null;
      if (!this.stopped) this.onIdle();
    }, this.graceMs);
  }

  /** Stops the countdown without calling `onIdle`. */
  cancel(): void {
    if (this.handle !== null) {
      this.timers.clear(this.handle);
      this.handle = null;
    }
  }

  /** Cancels and prevents any future `touch()` from scheduling. */
  dispose(): void {
    this.stopped = true;
    this.cancel();
  }

  get pending(): boolean {
    return this.handle !== null;
  }
}
