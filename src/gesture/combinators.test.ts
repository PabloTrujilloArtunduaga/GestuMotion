import { describe, expect, it } from "vitest";
import { CombinatorTracker, scoreCombinators } from "./combinators";
import { MultimodalEngine } from "./multimodal";

describe("scoreCombinators", () => {
  it("returns zero when any required modality is missing", () => {
    expect(scoreCombinators({}).combo_tilt_pinch).toBe(0);
    expect(scoreCombinators({ face: { head_tilt_right: 1 } }).combo_tilt_pinch).toBe(0);
    expect(scoreCombinators({ hand: { pinch: 1 } }).combo_tilt_pinch).toBe(0);
    expect(scoreCombinators({ pose: { arm_raise_left: 1 } }).combo_raised_palm).toBe(0);
  });

  it("uses the best gesture per modality group and a geometric mean across groups", () => {
    const scores = scoreCombinators({
      face: { head_tilt_left: 0.4, head_tilt_right: 0.9 },
      hand: { pinch: 0.64, open_palm: 0.7 },
      pose: { arm_raise_left: 0, arm_raise_right: 0.81 },
    });
    expect(scores.combo_tilt_pinch).toBeCloseTo(Math.sqrt(0.9 * 0.64), 5);
    // sqrt(0.81 * 0.7) ≈ 0.75299
    expect(scores.combo_raised_palm).toBeCloseTo(Math.sqrt(0.81 * 0.7), 5);
  });

  it("clamps out-of-range scores to 0..1", () => {
    const scores = scoreCombinators({
      face: { head_tilt_left: 2 },
      hand: { pinch: 5 },
    });
    expect(scores.combo_tilt_pinch).toBe(1);
  });
});

describe("CombinatorTracker", () => {
  it("starts a combo only after both modalities stay above the enter threshold", () => {
    const tracker = new CombinatorTracker();
    const events: string[] = [];
    let t = 0;
    // Face only first: nothing fires.
    for (let i = 0; i < 6; i += 1) {
      const update = tracker.update({ face: { head_tilt_left: 0.9 } }, (t += 33));
      events.push(...update.transitions.map((x) => `${x.type}:${x.gestureId}`));
    }
    expect(events).toHaveLength(0);

    // Add pinch: both high enough for the geometric mean to cross 0.65.
    for (let i = 0; i < 6; i += 1) {
      const update = tracker.update(
        { face: { head_tilt_left: 0.9 }, hand: { pinch: 0.9 } },
        (t += 33),
      );
      events.push(...update.transitions.map((x) => `${x.type}:${x.gestureId}`));
    }
    expect(events).toContain("started:combo_tilt_pinch");

    // Drop pinch: the combo completes.
    for (let i = 0; i < 6; i += 1) {
      const update = tracker.update({ face: { head_tilt_left: 0.9 } }, (t += 33));
      events.push(...update.transitions.map((x) => `${x.type}:${x.gestureId}`));
    }
    expect(events).toContain("completed:combo_tilt_pinch");
  });
});

describe("MultimodalEngine", () => {
  it("processes hand, face, and pose frames in one pass with source-tagged transitions", () => {
    const engine = new MultimodalEngine();
    engine.setMirrored(false);
    engine.startHeadCalibration(0);
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const face = {
      landmarks: [{ x: 0.5, y: 0.4, z: 0 }],
      blendshapes: { eyeBlinkLeft: 0, eyeBlinkRight: 0, jawOpen: 0 },
      transformationMatrix: identity,
      score: 1,
    };
    let t = 0;
    for (let i = 0; i < 32; i += 1) engine.process({ face }, (t += 50));
    const calibration = engine.getHeadCalibration(t);
    expect(calibration.status).toBe("calibrated");

    const result = engine.process({ face }, t + 33);
    expect(result.face.calibration.status).toBe("calibrated");
    expect(result.pose.detected).toBe(false);
    expect(result.hand.hands).toHaveLength(0);
    expect(result.transitions.filter((x) => x.source === "face")).toHaveLength(0);
  });

  it("cancels face gestures on modal disable and reports whether a face was tracked", () => {
    const engine = new MultimodalEngine();
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const blinkFrame = {
      landmarks: [{ x: 0.5, y: 0.4, z: 0 }],
      blendshapes: { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9, jawOpen: 0 },
      transformationMatrix: identity,
      score: 1,
    };
    let t = 0;
    let started = false;
    for (let i = 0; i < 8; i += 1) {
      const result = engine.process({ face: blinkFrame }, (t += 33));
      if (
        result.transitions.some(
          (x) => x.transition.type === "started" && x.transition.gestureId === "blink",
        )
      ) {
        started = true;
      }
    }
    expect(started).toBe(true);
    const { transitions, wasDetected } = engine.cancelFace(t + 33);
    expect(wasDetected).toBe(true);
    expect(transitions.map((x) => `${x.source}:${x.transition.type}:${x.transition.gestureId}`)).toEqual([
      "face:cancelled:blink",
    ]);
  });
});
