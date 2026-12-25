import { describe, expect, it } from "vitest";
import {
  AdaptiveQualityController,
  initialQualityForTier,
  lowerQuality,
  median,
  QUALITY_PROFILES,
} from "./adaptiveQuality";

describe("adaptive quality profiles", () => {
  it("steps down resolution and cadence monotonically", () => {
    expect(QUALITY_PROFILES.high.captureWidth).toBeGreaterThan(QUALITY_PROFILES.minimal.captureWidth);
    expect(QUALITY_PROFILES.reduced.maxInferenceHz).toBeLessThan(QUALITY_PROFILES.standard.maxInferenceHz);
    expect(QUALITY_PROFILES.minimal.poseEveryN).toBeGreaterThan(QUALITY_PROFILES.standard.poseEveryN);
    expect(lowerQuality("high")).toBe("standard");
    expect(lowerQuality("standard")).toBe("reduced");
    expect(lowerQuality("reduced")).toBe("minimal");
    expect(lowerQuality("minimal")).toBeNull();
  });

  it("picks a starting level per device tier", () => {
    expect(initialQualityForTier("high")).toBe("high");
    expect(initialQualityForTier("mid")).toBe("standard");
    expect(initialQualityForTier("low")).toBe("reduced");
  });

  it("computes the median for odd and even windows", () => {
    expect(median([10, 50, 20])).toBe(20);
    expect(median([10, 50, 20, 40])).toBe(30);
    expect(median([])).toBe(0);
  });
});

describe("AdaptiveQualityController", () => {
  const options = { thresholdMs: 65, windowSize: 10, slowWindowsRequired: 2 };

  it("steps down only after sustained slow windows", () => {
    const controller = new AdaptiveQualityController("standard", options);
    for (let i = 0; i < 9; i += 1) {
      expect(controller.push(90).changed).toBe(false);
    }
    // First complete slow window: no change yet.
    expect(controller.push(90)).toMatchObject({ level: "standard", changed: false, medianMs: 90 });
    // Second consecutive slow window: step down.
    for (let i = 0; i < 9; i += 1) controller.push(90);
    expect(controller.push(90)).toMatchObject({ level: "reduced", changed: true, medianMs: 90 });
  });

  it("ignores an isolated slow window and stays at the floor", () => {
    const controller = new AdaptiveQualityController("high", options);
    for (let i = 0; i < 10; i += 1) controller.push(90);
    for (let i = 0; i < 10; i += 1) controller.push(20);
    expect(controller.currentLevel).toBe("high");

    const floor = new AdaptiveQualityController("minimal", options);
    let changed = false;
    for (let i = 0; i < 50; i += 1) changed = floor.push(120).changed || changed;
    expect(changed).toBe(false);
    expect(floor.currentLevel).toBe("minimal");
  });

  it("ignores invalid samples and resets cleanly", () => {
    const controller = new AdaptiveQualityController("standard", options);
    expect(controller.push(Number.NaN).changed).toBe(false);
    expect(controller.push(-5).changed).toBe(false);
    for (let i = 0; i < 10; i += 1) controller.push(100);
    controller.reset("high");
    expect(controller.currentLevel).toBe("high");
    expect(controller.currentMedianMs).toBe(0);
  });
});
