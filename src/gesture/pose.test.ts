import { describe, expect, it } from "vitest";
import { POSE_INDEX, PoseTracker, scorePose } from "./pose";
import type { PoseFrame, PoseLandmark } from "./types";

interface PoseOptions {
  leftWristY?: number;
  rightWristY?: number;
  leftShoulderY?: number;
  rightShoulderY?: number;
  visibility?: number;
  wristVisibility?: number;
}

function poseFrame(options: PoseOptions = {}): PoseFrame {
  const vis = options.visibility ?? 0.95;
  const make = (x: number, y: number, v = vis): PoseLandmark => ({ x, y, z: 0, visibility: v });
  const landmarks: PoseLandmark[] = Array.from({ length: 33 }, () => make(0.5, 0.8, 0));
  const lsY = options.leftShoulderY ?? 0.5;
  const rsY = options.rightShoulderY ?? 0.5;
  landmarks[POSE_INDEX.nose] = make(0.5, 0.3);
  landmarks[POSE_INDEX.leftShoulder] = make(0.4, lsY);
  landmarks[POSE_INDEX.rightShoulder] = make(0.6, rsY);
  // Subject's left arm is on image-right in raw unmirrored frames.
  landmarks[POSE_INDEX.leftElbow] = make(0.36, 0.62);
  landmarks[POSE_INDEX.rightElbow] = make(0.64, 0.62);
  landmarks[POSE_INDEX.leftWrist] = make(
    0.35,
    options.leftWristY ?? 0.72,
    options.wristVisibility ?? vis,
  );
  landmarks[POSE_INDEX.rightWrist] = make(
    0.65,
    options.rightWristY ?? 0.72,
    options.wristVisibility ?? vis,
  );
  landmarks[POSE_INDEX.leftHip] = make(0.44, 0.9);
  landmarks[POSE_INDEX.rightHip] = make(0.56, 0.9);
  return { landmarks, world: landmarks.map(({ x, y, z }) => ({ x, y, z })), score: 0.99 };
}

describe("scorePose", () => {
  it("scores an upright pose with arms down as zero", () => {
    const { scores } = scorePose(poseFrame());
    expect(scores).toEqual({
      arm_raise_left: 0,
      arm_raise_right: 0,
      lean_left: 0,
      lean_right: 0,
    });
  });

  it("scores a raised left arm and ignores the other arm", () => {
    // Shoulder width = 0.2. Wrist 0.22 above shoulder = 1.1 shoulder widths.
    const { scores } = scorePose(poseFrame({ leftWristY: 0.5 - 0.22 }));
    expect(scores.arm_raise_left).toBe(1);
    expect(scores.arm_raise_right).toBe(0);
  });

  it("scores shoulder inclination as lean left or right", () => {
    // Shoulder width = 0.2. Lower shoulder by 0.07 = 0.35 shoulder widths (past the 0.32 full mark).
    const left = scorePose(poseFrame({ leftShoulderY: 0.57 }));
    expect(left.scores.lean_left).toBe(1);
    expect(left.scores.lean_right).toBe(0);
    const right = scorePose(poseFrame({ rightShoulderY: 0.57 }));
    expect(right.scores.lean_right).toBe(1);
    expect(right.scores.lean_left).toBe(0);
  });
});

describe("PoseTracker", () => {
  it("starts arm_raise_left after debounce and completes when the arm lowers", () => {
    const tracker = new PoseTracker();
    const raised = poseFrame({ leftWristY: 0.5 - 0.22 });
    const upright = poseFrame();
    const events: string[] = [];
    let t = 0;
    for (let i = 0; i < 8; i += 1) {
      const update = tracker.update(raised, (t += 33));
      events.push(...update.transitions.map((x) => `${x.type}:${x.gestureId}`));
    }
    expect(updateTracked(events)).toBe(true);
    for (let i = 0; i < 8; i += 1) {
      const update = tracker.update(upright, (t += 33));
      events.push(...update.transitions.map((x) => `${x.type}:${x.gestureId}`));
    }
    expect(events).toContain("started:arm_raise_left");
    expect(events).toContain("completed:arm_raise_left");
    expect(events.some((e) => e.startsWith("started:arm_raise_right"))).toBe(false);
  });

  it("detects lean_left and cancels it on visibility drop instead of completing", () => {
    const tracker = new PoseTracker();
    const leaning = poseFrame({ leftShoulderY: 0.57 });
    let t = 0;
    let started = false;
    for (let i = 0; i < 8; i += 1) {
      const update = tracker.update(leaning, (t += 33));
      if (update.transitions.some((x) => x.type === "started" && x.gestureId === "lean_left")) {
        started = true;
      }
    }
    expect(started).toBe(true);

    // Visibility drops: the body is low confidence, so the gesture must be cancelled.
    const hidden = poseFrame({ leftShoulderY: 0.57, visibility: 0.1, wristVisibility: 0.1 });
    const drop = tracker.update(hidden, (t += 33));
    expect(drop.detected).toBe(false);
    expect(drop.lost).toBe(true);
    expect(drop.transitions.map((x) => `${x.type}:${x.gestureId}`)).toEqual([
      "cancelled:lean_left",
    ]);
    expect(drop.transitions.some((x) => x.type === "completed")).toBe(false);

    // Repeated low-confidence frames do not fire lost again.
    const again = tracker.update(hidden, t + 33);
    expect(again.lost).toBe(false);
    expect(again.transitions).toHaveLength(0);
  });

  it("treats an occluded wrist as lost even when the torso is visible", () => {
    const tracker = new PoseTracker();
    const raised = poseFrame({ leftWristY: 0.5 - 0.22 });
    let t = 0;
    for (let i = 0; i < 8; i += 1) tracker.update(raised, (t += 33));
    const occluded = poseFrame({ leftWristY: 0.5 - 0.22, wristVisibility: 0.2 });
    const update = tracker.update(occluded, t + 33);
    expect(update.detected).toBe(false);
    expect(update.lost).toBe(true);
    expect(update.transitions.some((x) => x.type === "cancelled")).toBe(true);
  });

  it("stays undetected while visibility is below the threshold", () => {
    const tracker = new PoseTracker();
    const update = tracker.update(poseFrame({ visibility: 0.2, wristVisibility: 0.2 }), 100);
    expect(update.detected).toBe(false);
    expect(update.lost).toBe(false);
    expect(update.track.state).toBe("idle");
  });

  it("emits POSE-style lost flag only once per visibility drop", () => {
    const tracker = new PoseTracker();
    let t = 0;
    for (let i = 0; i < 3; i += 1) tracker.update(poseFrame(), (t += 33));
    const lost = tracker.update(null, (t += 33));
    expect(lost.lost).toBe(true);
    const stillGone = tracker.update(poseFrame({ visibility: 0.1, wristVisibility: 0.1 }), t + 33);
    expect(stillGone.lost).toBe(false);
  });
});

function updateTracked(events: string[]): boolean {
  return events.some((e) => e === "started:arm_raise_left");
}
