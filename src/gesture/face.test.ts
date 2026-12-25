import { describe, expect, it } from "vitest";
import { CALIBRATION_MS, FaceTracker, anglesFromMatrix, scoreFace } from "./face";
import type { FaceFrame } from "./types";

const DEG = Math.PI / 180;

/** Builds the same column-major transformation matrix convention FaceLandmarker returns. */
function faceMatrix(yawRaw: number, pitchRaw: number, rollRaw: number): number[] {
  const y = yawRaw * DEG;
  const p = pitchRaw * DEG;
  const r = rollRaw * DEG;
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  // Row-major R = Ry(yaw) * Rx(pitch) * Rz(roll).
  const R = [
    [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp],
    [cp * sr, cp * cr, -sp],
    [-sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp],
  ];
  const data = new Array<number>(16).fill(0);
  for (let col = 0; col < 3; col += 1) {
    for (let row = 0; row < 3; row += 1) data[col * 4 + row] = R[row][col];
  }
  data[15] = 1;
  return data;
}

function faceFrame(options: {
  yaw?: number;
  pitch?: number;
  roll?: number;
  blink?: number;
  jaw?: number;
}): FaceFrame {
  const blink = options.blink ?? 0;
  return {
    landmarks: [
      { x: 0.5, y: 0.3, z: 0 },
      { x: 0.5, y: 0.42, z: 0 },
    ],
    blendshapes: { eyeBlinkLeft: blink, eyeBlinkRight: blink, jawOpen: options.jaw ?? 0 },
    transformationMatrix: faceMatrix(options.yaw ?? 0, options.pitch ?? 0, options.roll ?? 0),
    score: 0.99,
  };
}

/** Feeds neutral frames for the calibration window, then returns the tracker. */
function calibratedTracker(options?: { yaw?: number; pitch?: number; roll?: number; mirrored?: boolean }) {
  const tracker = new FaceTracker();
  tracker.setMirrored(options?.mirrored ?? false);
  const neutral = {
    yaw: options?.yaw ?? 4,
    pitch: options?.pitch ?? 12,
    roll: options?.roll ?? -3,
  };
  tracker.startCalibration(0);
  let t = 0;
  while (t <= CALIBRATION_MS) {
    tracker.update(faceFrame(neutral), t);
    t += 50;
  }
  return { tracker, neutral, next: t };
}

describe("anglesFromMatrix", () => {
  it("recovers yaw, pitch, and roll from a rotation matrix", () => {
    const angles = anglesFromMatrix(faceMatrix(15, -10, 8));
    expect(angles).not.toBeNull();
    expect(angles?.yaw).toBeCloseTo(15, 4);
    expect(angles?.pitch).toBeCloseTo(-10, 4);
    expect(angles?.roll).toBeCloseTo(8, 4);
  });

  it("returns null when the matrix is missing or too short", () => {
    expect(anglesFromMatrix(undefined)).toBeNull();
    expect(anglesFromMatrix([1, 0, 0])).toBeNull();
  });
});

describe("scoreFace", () => {
  it("keeps every head score at zero inside the dead zone", () => {
    for (const angle of [-9, -5, 0, 5, 9]) {
      expect(scoreFace({ angles: { yaw: angle, pitch: 0, roll: 0 }, calibrated: true, blink: 0, mouthOpen: 0 }).head_turn_right).toBe(0);
    }
    for (const angle of [-7, 0, 7]) {
      expect(scoreFace({ angles: { yaw: 0, pitch: 0, roll: angle }, calibrated: true, blink: 0, mouthOpen: 0 }).head_tilt_right).toBe(0);
    }
    for (const angle of [-9, 0, 9]) {
      expect(scoreFace({ angles: { yaw: 0, pitch: angle, roll: 0 }, calibrated: true, blink: 0, mouthOpen: 0 }).head_look_down).toBe(0);
    }
  });

  it("disables head scores until a neutral calibration exists", () => {
    const scores = scoreFace({
      angles: { yaw: 30, pitch: -30, roll: 25 },
      calibrated: false,
      blink: 0.8,
      mouthOpen: 0.8,
    });
    expect(scores.head_turn_right).toBe(0);
    expect(scores.head_look_up).toBe(0);
    expect(scores.head_tilt_right).toBe(0);
    expect(scores.blink).toBe(1);
    expect(scores.mouth_open).toBe(1);
  });
});

describe("FaceTracker calibration", () => {
  it("calibrates the neutral pose over the calibration window", () => {
    const { tracker, neutral, next } = calibratedTracker();
    const calibration = tracker.getCalibration(next);
    expect(calibration.status).toBe("calibrated");
    expect(calibration.progress).toBe(1);
    const stored = tracker.getNeutral();
    expect(stored?.yaw).toBeCloseTo(neutral.yaw, 3);
    expect(stored?.pitch).toBeCloseTo(neutral.pitch, 3);
    expect(stored?.roll).toBeCloseTo(neutral.roll, 3);
  });

  it("reports progress and waits for face samples when no face is visible", () => {
    const tracker = new FaceTracker();
    tracker.startCalibration(0);
    const mid = tracker.update(null, 750);
    expect(mid.calibration.status).toBe("calibrating");
    expect(mid.calibration.progress).toBeCloseTo(0.5, 2);
    expect(mid.calibration.remainingMs).toBe(750);

    // Window elapsed but no face was ever seen: stay calibrating, no neutral set.
    const late = tracker.update(null, 3000);
    expect(late.calibration.status).toBe("calibrating");
    expect(late.calibration.remainingMs).toBe(0);
    expect(tracker.getNeutral()).toBeNull();
  });

  it("completes calibration after enough samples once the window has elapsed", () => {
    const tracker = new FaceTracker();
    tracker.startCalibration(0);
    // 1600 ms with a delayed first detection: 5 samples at 1600..1800 complete it.
    let last = tracker.update(null, 1600);
    expect(last.calibration.status).toBe("calibrating");
    for (let i = 0; i < 5; i += 1) {
      last = tracker.update(faceFrame({ yaw: 3, pitch: 8, roll: 0 }), 1600 + i * 50);
    }
    expect(last.calibration.status).toBe("calibrated");
    expect(tracker.getNeutral()?.yaw).toBeCloseTo(3, 3);
  });
});

describe("FaceTracker dead zone and gestures", () => {
  it("ignores head jitter inside the dead zone", () => {
    const { tracker, neutral } = calibratedTracker();
    let latest = tracker.update(faceFrame(neutral), CALIBRATION_MS);
    const transitions = [];
    for (let i = 1; i <= 30; i += 1) {
      const jitter = i % 2 === 0 ? 7 : -7;
      latest = tracker.update(
        faceFrame({ yaw: neutral.yaw + jitter, pitch: neutral.pitch + 7, roll: neutral.roll + jitter }),
        CALIBRATION_MS + i * 33,
      );
      transitions.push(...latest.transitions);
    }
    expect(transitions).toHaveLength(0);
    expect(latest.track.state).toBe("idle");
    expect(latest.track.gestureId).toBeNull();
  });

  it("starts head_tilt_left beyond the dead zone and completes on return to neutral", () => {
    const { tracker, neutral, next } = calibratedTracker();
    let t = next;
    let started: string | null = null;
    let completed: string | null = null;
    for (let i = 0; i < 10; i += 1) {
      const update = tracker.update(
        faceFrame({ ...neutral, roll: neutral.roll - 18 }),
        (t += 33),
      );
      for (const transition of update.transitions) {
        if (transition.type === "started") started = transition.gestureId;
        if (transition.type === "completed") completed = transition.gestureId;
      }
    }
    expect(started).toBe("head_tilt_left");
    for (let i = 0; i < 10; i += 1) {
      const update = tracker.update(faceFrame(neutral), (t += 33));
      for (const transition of update.transitions) {
        if (transition.type === "completed") completed = transition.gestureId;
      }
    }
    expect(completed).toBe("head_tilt_left");
  });

  it("follows the mirror setting for yaw and roll directions", () => {
    // Raw yaw +20 with mirroring on appears as a turn to preview-left.
    const { tracker, neutral, next } = calibratedTracker({ mirrored: true });
    let started: string | null = null;
    let t = next;
    for (let i = 0; i < 10; i += 1) {
      const update = tracker.update(
        faceFrame({ ...neutral, yaw: neutral.yaw + 20 }),
        (t += 33),
      );
      for (const transition of update.transitions) {
        if (transition.type === "started") started = transition.gestureId;
      }
    }
    expect(started).toBe("head_turn_left");
  });

  it("does not treat raw uncalibrated pose offsets as gestures", () => {
    const tracker = new FaceTracker();
    // Head yawed 25° without any calibration: head scores stay zero.
    const update = tracker.update(faceFrame({ yaw: 25, pitch: 0, roll: 0 }), 100);
    expect(update.track.scores.head_turn_right).toBe(0);
    expect(update.transitions).toHaveLength(0);
  });

  it("detects blink and mouth open from blendshapes", () => {
    const tracker = new FaceTracker();
    let t = 0;
    const events: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const update = tracker.update(faceFrame({ blink: 0.9 }), (t += 30));
      events.push(...update.transitions.map((x) => `${x.type}:${x.gestureId}`));
    }
    for (let i = 0; i < 8; i += 1) {
      const update = tracker.update(faceFrame({ jaw: 0.9 }), (t += 30));
      events.push(...update.transitions.map((x) => `${x.type}:${x.gestureId}`));
    }
    expect(events).toContain("started:blink");
    expect(events).toContain("completed:blink");
    expect(events).toContain("started:mouth_open");
  });

  it("cancels an active face gesture on tracking loss instead of completing it", () => {
    const { tracker, neutral, next } = calibratedTracker();
    let t = next;
    let active = false;
    for (let i = 0; i < 10; i += 1) {
      const update = tracker.update(faceFrame({ ...neutral, pitch: neutral.pitch - 20 }), (t += 33));
      if (update.transitions.some((x) => x.type === "started")) active = true;
    }
    expect(active).toBe(true);
    const lost = tracker.update(null, (t += 33));
    expect(lost.lost).toBe(true);
    expect(lost.transitions.map((x) => `${x.type}:${x.gestureId}`)).toEqual([
      "cancelled:head_look_up",
    ]);
    const again = tracker.update(null, t + 33);
    expect(again.lost).toBe(false);
  });
});
