import { describe, expect, it } from "vitest";
import { GestureEngine } from "./engine";
import {
  POSE_ACCURACY,
  eventSummary,
  fixtureFrameToHandFrames,
  getFixture,
  runFixture,
  runMultimodalFixture,
} from "./fixtures";
import type { FixtureEvent } from "./fixtures";

function fixture(name: string) {
  const found = getFixture(name);
  if (!found) throw new Error(`Missing fixture: ${name}`);
  return found;
}

function countEvents(events: readonly FixtureEvent[], type: FixtureEvent["type"], gestureId?: string) {
  return events.filter((e) => e.type === type && (gestureId === undefined || e.gestureId === gestureId)).length;
}

describe("synthetic fixture integration", () => {
  it("recognizes and cleanly completes a steady open palm", () => {
    const run = runFixture(fixture("open_palm_steady"));
    expect(eventSummary(run.events)).toEqual([
      "Right:started:open_palm",
      "Right:completed:open_palm",
    ]);
  });

  it("recognizes pinch and completes on release", () => {
    const run = runFixture(fixture("pinch_hold_release"));
    expect(eventSummary(run.events)).toEqual(["Right:started:pinch", "Right:completed:pinch"]);
    const started = run.events.find((e) => e.type === "started");
    expect(started?.confidence).toBeGreaterThanOrEqual(0.65);
  });

  it("transitions from closed fist to open palm with hysteresis", () => {
    const run = runFixture(fixture("fist_to_palm_transition"));
    expect(eventSummary(run.events)).toEqual([
      "Right:started:closed_fist",
      "Right:completed:closed_fist",
      "Right:started:open_palm",
      "Right:completed:open_palm",
    ]);
  });

  it("does not flicker during a jittery pinch hold", () => {
    const run = runFixture(fixture("jittery_pinch_noise"));
    expect(countEvents(run.events, "started", "pinch")).toBe(1);
    expect(countEvents(run.events, "completed", "pinch")).toBe(1);
    expect(countEvents(run.events, "cancelled")).toBe(0);
    expect(run.events).toHaveLength(2);
  });

  it("cancels an active pinch on tracking loss and never emits completed", () => {
    const run = runFixture(fixture("tracking_loss_mid_grab"));
    expect(eventSummary(run.events)).toEqual(["Right:started:pinch", "Right:cancelled:pinch"]);
    expect(countEvents(run.events, "completed")).toBe(0);
  });

  it.each([
    ["swipe_left_fast", "swipe_left"],
    ["swipe_right_fast", "swipe_right"],
    ["swipe_up_fast", "swipe_up"],
    ["swipe_down_fast", "swipe_down"],
  ])("detects %s as %s", (fixtureName, gesture) => {
    const run = runFixture(fixture(fixtureName));
    expect(countEvents(run.events, "started", gesture)).toBe(1);
    expect(countEvents(run.events, "completed", gesture)).toBe(1);
    expect(countEvents(run.events, "cancelled")).toBe(0);
    // Only the expected direction fires.
    const startedDynamics = run.events.filter((e) => e.type === "started" && e.gestureId.startsWith("swipe_"));
    expect(startedDynamics.map((e) => e.gestureId)).toEqual([gesture]);
  });

  it("swipe direction follows the mirror setting", () => {
    // The fixture's raw x increases (preview-left when mirrored). With mirroring
    // turned off it must report as swipe_right instead.
    const data = fixture("swipe_left_fast");
    const engine = new GestureEngine();
    engine.setMirrored(false);
    const events: FixtureEvent[] = [];
    for (const frame of data.frames) {
      const result = engine.process(fixtureFrameToHandFrames(frame), frame.t);
      for (const { handedness, transition } of result.transitions) {
        events.push({ handedness, ...transition });
      }
    }
    expect(countEvents(events, "started", "swipe_right")).toBe(1);
    expect(countEvents(events, "started", "swipe_left")).toBe(0);
  });

  it.each([
    ["circle_cw", "circle_cw"],
    ["circle_ccw", "circle_ccw"],
  ])("detects %s as %s", (fixtureName, gesture) => {
    const run = runFixture(fixture(fixtureName));
    expect(countEvents(run.events, "started", gesture)).toBe(1);
    expect(countEvents(run.events, "completed", gesture)).toBe(1);
    const startedDynamics = run.events.filter(
      (e) => e.type === "started" && (e.gestureId === "circle_cw" || e.gestureId === "circle_ccw"),
    );
    expect(startedDynamics.map((e) => e.gestureId)).toEqual([gesture]);
  });

  it.each([
    ["two_hand_spread", "two_hand_spread"],
    ["two_hand_pinch", "two_hand_pinch"],
  ])("detects %s with handedness Both", (fixtureName, gesture) => {
    const run = runFixture(fixture(fixtureName));
    const bothEvents = run.events.filter((e) => e.handedness === "Both");
    expect(bothEvents.some((e) => e.type === "started" && e.gestureId === gesture)).toBe(true);
    expect(bothEvents.some((e) => e.type === "completed" && e.gestureId === gesture)).toBe(true);
    expect(bothEvents.some((e) => e.type === "cancelled")).toBe(false);
  });

  it("cancels a two-hand gesture when one hand leaves", () => {
    const engine = new GestureEngine();
    const spread = fixture("two_hand_spread");
    let becameActive = false;
    for (const frame of spread.frames) {
      const result = engine.process(fixtureFrameToHandFrames(frame), frame.t);
      if (result.twoHand.state === "active") {
        becameActive = true;
        break;
      }
    }
    expect(becameActive).toBe(true);

    // Feed only one hand at a later timestamp.
    const singleHand = spread.frames[0];
    const oneHand = { ...singleHand, t: 5000, hands: singleHand.hands.slice(0, 1) };
    const result = engine.process(fixtureFrameToHandFrames(oneHand), 5000);
    const cancelled = result.transitions.some(
      (t) => t.handedness === "Both" && t.transition.type === "cancelled",
    );
    expect(cancelled).toBe(true);
  });

  it("meets the ≥ 92% static pose accuracy gate on synthetic fixtures", () => {
    let correct = 0;
    let total = 0;
    for (const segment of POSE_ACCURACY.segments) {
      const engine = new GestureEngine();
      engine.setMirrored(true);
      segment.frames.forEach((frame, index) => {
        const result = engine.process(fixtureFrameToHandFrames(frame), frame.t);
        if (index < 6) return; // skip debounce warm-up
        const hand = result.hands[0];
        total += 1;
        if (hand && hand.state === "active" && hand.gestureId === segment.gesture) correct += 1;
      });
    }
    expect(total).toBe(POSE_ACCURACY.segments.length * 9);
    expect(correct / total).toBeGreaterThanOrEqual(0.92);
  });
});

describe("face and pose fixture integration", () => {
  it("calibrates, ignores jitter inside the head dead zone, then tilts once", () => {
    const data = fixture("head_tilt_deadzone");
    const run = runMultimodalFixture(data);
    const faceEvents = run.events.filter((e) => e.source === "face");
    expect(faceEvents.map((e) => `${e.transition.type}:${e.transition.gestureId}`)).toEqual([
      "started:head_tilt_right",
      "completed:head_tilt_right",
    ]);
    // Calibration (1500 ms) + dead-zone jitter (1000 ms) must not trigger anything.
    expect(faceEvents.every((e) => e.timestamp >= 2500)).toBe(true);
    const headIds = [
      "head_turn_left",
      "head_turn_right",
      "head_look_up",
      "head_look_down",
      "head_tilt_left",
      "head_tilt_right",
    ] as const;
    for (const result of run.results) {
      if (result.timestamp >= 2500) break;
      for (const id of headIds) expect(result.face.track.scores[id]).toBe(0);
    }
    expect(run.results.at(-1)?.face.calibration.status).toBe("calibrated");
  });

  it("detects blink and mouth open from face blendshapes", () => {
    const run = runMultimodalFixture(fixture("head_blink_mouth"));
    const faceEvents = run.events
      .filter((e) => e.source === "face")
      .map((e) => `${e.transition.type}:${e.transition.gestureId}`);
    expect(faceEvents).toEqual([
      "started:blink",
      "completed:blink",
      "started:mouth_open",
      "completed:mouth_open",
    ]);
  });

  it("cancels arm_raise_left when wrist visibility drops below the threshold", () => {
    const run = runMultimodalFixture(fixture("pose_arm_visibility_drop"));
    const poseEvents = run.events.filter((e) => e.source === "pose");
    expect(poseEvents.map((e) => `${e.transition.type}:${e.transition.gestureId}`)).toEqual([
      "started:arm_raise_left",
      "cancelled:arm_raise_left",
    ]);
    // The visibility drop must mark the pose lost exactly once and never complete.
    const lostFrames = run.results.filter((r) => r.pose.lost);
    expect(lostFrames).toHaveLength(1);
    expect(run.results.some((r) => r.pose.transitions.some((t) => t.type === "completed"))).toBe(false);
    expect(run.results.at(-1)?.pose.detected).toBe(true);
  });

  it("detects lean_left and completes when the shoulders level out", () => {
    const run = runMultimodalFixture(fixture("pose_lean_left"));
    const poseEvents = run.events.filter((e) => e.source === "pose");
    expect(poseEvents.map((e) => `${e.transition.type}:${e.transition.gestureId}`)).toEqual([
      "started:lean_left",
      "completed:lean_left",
    ]);
  });
});
