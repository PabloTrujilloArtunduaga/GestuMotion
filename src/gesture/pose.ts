import { clamp01, remap01 } from "./normalize";
import { DEFAULT_GESTURE_CONFIG, GestureStateMachine } from "./stateMachine";
import type { GestureConfig, GestureTransition } from "./stateMachine";
import { POSE_GESTURES } from "./types";
import type { GestureLifecycle, PoseFrame, PoseGestureId, PoseTrack, Vec3 } from "./types";

/** MediaPipe Pose landmark indices used by the rule-based scorers. */
export const POSE_INDEX = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
} as const;

const KEY_LANDMARKS = [
  POSE_INDEX.leftShoulder,
  POSE_INDEX.rightShoulder,
  POSE_INDEX.leftElbow,
  POSE_INDEX.rightElbow,
  POSE_INDEX.leftWrist,
  POSE_INDEX.rightWrist,
  POSE_INDEX.leftHip,
  POSE_INDEX.rightHip,
] as const;

/** Every key joint must be at least this visible; otherwise the body is treated as lost. */
export const POSE_VISIBILITY_MIN = 0.5;

/** Wrist elevation above its shoulder, in shoulder widths: 0 at shoulder, 1 at full raise. */
export const ARM_RAISE_RANGE = { min: 0.15, full: 0.75 } as const;
/** Shoulder inclination, normalized by shoulder width. */
export const LEAN_RANGE = { min: 0.12, full: 0.32 } as const;

export function emptyPoseScores(): Record<PoseGestureId, number> {
  const scores = {} as Record<PoseGestureId, number>;
  for (const id of POSE_GESTURES) scores[id] = 0;
  return scores;
}

/** True when the pose has enough visible key joints to trust its coordinates. */
export function isPoseVisible(frame: PoseFrame | null): boolean {
  if (!frame || frame.landmarks.length <= Math.max(...KEY_LANDMARKS)) return false;
  for (const index of KEY_LANDMARKS) {
    const point = frame.landmarks[index];
    if (!point || !(point.visibility >= POSE_VISIBILITY_MIN)) return false;
  }
  return true;
}

/**
 * Rule-based body scorers:
 * - arm raise: wrist above shoulder, normalized by shoulder width (per side);
 * - lean: shoulder line inclination, normalized by shoulder width (per side).
 * Uses the subject's own side (MediaPipe labels 11/15 as left, 12/16 as right).
 */
export function scorePose(frame: PoseFrame): {
  scores: Record<PoseGestureId, number>;
  armRaise: { left: number; right: number };
  lean: { left: number; right: number };
} {
  const lm = frame.landmarks;
  const ls = lm[POSE_INDEX.leftShoulder];
  const rs = lm[POSE_INDEX.rightShoulder];
  const lw = lm[POSE_INDEX.leftWrist];
  const rw = lm[POSE_INDEX.rightWrist];
  const width = Math.max(Math.abs(rs.x - ls.x), 0.05);

  const leftElevation = (ls.y - lw.y) / width;
  const rightElevation = (rs.y - rw.y) / width;
  const armRaise = {
    left: clamp01(remap01(leftElevation, ARM_RAISE_RANGE.min, ARM_RAISE_RANGE.full)),
    right: clamp01(remap01(rightElevation, ARM_RAISE_RANGE.min, ARM_RAISE_RANGE.full)),
  };

  // Positive when the subject's left shoulder is lower than the right shoulder.
  const shoulderTilt = (ls.y - rs.y) / width;
  const lean = {
    left: clamp01(remap01(shoulderTilt, LEAN_RANGE.min, LEAN_RANGE.full)),
    right: clamp01(remap01(-shoulderTilt, LEAN_RANGE.min, LEAN_RANGE.full)),
  };

  return {
    armRaise,
    lean,
    scores: {
      arm_raise_left: armRaise.left,
      arm_raise_right: armRaise.right,
      lean_left: lean.left,
      lean_right: lean.right,
    },
  };
}

export interface PoseUpdate {
  track: PoseTrack;
  transitions: GestureTransition<PoseGestureId>[];
  detected: boolean;
  /** True only on the frame where a previously visible body disappears. */
  lost: boolean;
}

/**
 * Pure-TS body pipeline: visibility gating, arm raise and shoulder inclination
 * scores, and a hysteresis state machine. A visibility drop cancels active
 * gestures instead of completing them.
 */
export class PoseTracker {
  private machine: GestureStateMachine<PoseGestureId>;
  private wasDetected = false;

  constructor(config: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.machine = new GestureStateMachine<PoseGestureId>(config, POSE_GESTURES);
  }

  setConfig(config: GestureConfig): void {
    this.machine.setConfig(config);
  }

  private emptyTrack(detected: boolean, state: GestureLifecycle): PoseTrack {
    return {
      detected,
      armRaise: { left: 0, right: 0 },
      lean: { left: 0, right: 0 },
      center: null,
      scores: emptyPoseScores(),
      state,
      gestureId: null,
      gestureScore: 0,
    };
  }

  update(frame: PoseFrame | null, timestampMs: number): PoseUpdate {
    if (!isPoseVisible(frame)) {
      const transitions = this.machine.cancel(timestampMs);
      const lost = this.wasDetected;
      this.wasDetected = false;
      const state = this.machine.getState();
      return {
        track: this.emptyTrack(false, state.state),
        transitions,
        detected: false,
        lost,
      };
    }

    this.wasDetected = true;
    const visibleFrame = frame as PoseFrame;
    const { scores, armRaise, lean } = scorePose(visibleFrame);
    const transitions = this.machine.update(scores, timestampMs);
    const state = this.machine.getState();
    const lm = visibleFrame.landmarks;
    const ls = lm[POSE_INDEX.leftShoulder];
    const rs = lm[POSE_INDEX.rightShoulder];
    const center: Vec3 = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2, z: (ls.z + rs.z) / 2 };

    return {
      track: {
        detected: true,
        armRaise,
        lean,
        center,
        scores,
        state: state.state,
        gestureId: state.gestureId,
        gestureScore: state.score,
      },
      transitions,
      detected: true,
      lost: false,
    };
  }

  /** Cancels active body gestures (modality off, camera stop, tab hidden). */
  cancelAll(timestampMs: number): { transitions: GestureTransition<PoseGestureId>[]; wasDetected: boolean } {
    const transitions = this.machine.cancel(timestampMs);
    const wasDetected = this.wasDetected;
    this.wasDetected = false;
    return { transitions, wasDetected };
  }
}
