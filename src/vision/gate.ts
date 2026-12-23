/**
 * Single-slot backpressure gate: at most one frame is in flight in the worker.
 * Stale frames are skipped instead of queued (see docs/PERFORMANCE_STRATEGY.md).
 */
export class InFlightGate {
  private inFlight = false;

  get isInFlight(): boolean {
    return this.inFlight;
  }

  /** Returns true when the caller may dispatch a frame now. */
  tryEnter(): boolean {
    if (this.inFlight) return false;
    this.inFlight = true;
    return true;
  }

  /** Call after a RESULT, ERROR, or failed frame creation. */
  leave(): void {
    this.inFlight = false;
  }

  reset(): void {
    this.inFlight = false;
  }
}
