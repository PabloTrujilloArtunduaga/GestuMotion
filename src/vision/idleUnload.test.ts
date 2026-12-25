import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IdleUnloader } from "./idleUnload";

describe("IdleUnloader", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calls onIdle once after the grace period", () => {
    const onIdle = vi.fn();
    const unloader = new IdleUnloader(onIdle, 30_000);
    unloader.touch();
    expect(unloader.pending).toBe(true);
    vi.advanceTimersByTime(29_999);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
    expect(unloader.pending).toBe(false);
    // No repeat calls after firing.
    vi.advanceTimersByTime(60_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("restarts the countdown on every touch", () => {
    const onIdle = vi.fn();
    const unloader = new IdleUnloader(onIdle, 1_000);
    for (let i = 0; i < 10; i += 1) {
      unloader.touch();
      vi.advanceTimersByTime(900);
    }
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("does not unload after cancel or dispose", () => {
    const onIdle = vi.fn();
    const unloader = new IdleUnloader(onIdle, 1_000);
    unloader.touch();
    unloader.cancel();
    expect(unloader.pending).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(onIdle).not.toHaveBeenCalled();

    unloader.touch();
    unloader.dispose();
    vi.advanceTimersByTime(5_000);
    expect(onIdle).not.toHaveBeenCalled();

    // touch after dispose is ignored.
    unloader.touch();
    expect(unloader.pending).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(onIdle).not.toHaveBeenCalled();
  });
});
