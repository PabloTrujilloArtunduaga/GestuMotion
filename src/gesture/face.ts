import { clamp01, remap01 } from "./normalize";
import { DEFAULT_GESTURE_CONFIG, GestureStateMachine } from "./stateMachine";
import type { GestureConfig, GestureTransition } from "./stateMachine";
import { FACE_GESTURES } from "./types";
import type {
  CalibrationStatus,
  FaceFrame,
  FaceGestureId,
  FaceTrack,
  HeadAngles,
  HeadCalibrationState,
} from "./types";

const DEG = 180 / Math.PI;

/** Neutral head calibration duration (see docs/USE_CASES.md UC-05). */
export const CALIBRATION_MS = 1500;
const MIN_CALIBRATION_SAMPLES = 5;

/** Dead zones below the neutral pose. Inside these angles every head score is 0. */
export const HEAD_DEAD_ZONE = { yaw: 10, pitch: 10, roll: 8 } as const;
/** Angle past the dead zone at which a head gesture reaches score 1. */
export const HEAD_SPAN = { yaw: 14, pitch: 15, roll: 12 } as const;

export const BLINK_RANGE = { min: 0.45, full: 0.7 } as const;
export const MOUTH_RANGE = { min: 0.35, full: 0.65 } as const;

const NO_ANGLES: HeadAngles = { yaw: 0, pitch: 0, roll: 0 };

/**
 * Decomposes the rotation part of a 4x4 column-major matrix into yaw/pitch/roll
 * in degrees. Uses R = Ry(yaw) * Rx(pitch) * Rz(roll), with +yaw turning the
 * nose toward image right, +pitch looking down, and +roll raising the image-right side.
 */
export function anglesFromMatrix(data: readonly number[] | undefined): HeadAngles | null {
  if (!data || data.length < 16) return null;
  // Column-major: r[row][col] = data[col * 4 + row].
  const r02 = data[8];
  const r12 = data[9];
  const r22 = data[10];
  const r10 = data[1];
  const r11 = data[5];
  const pitch = Math.asin(-Math.max(-1, Math.min(1, r12)));
  const yaw = Math.atan2(r02, r22);
  const roll = Math.atan2(r10, r11);
  if (![yaw, pitch, roll].every(Number.isFinite)) return null;
  return { yaw: yaw * DEG, pitch: pitch * DEG, roll: roll * DEG };
}

function meanAngles(samples: readonly HeadAngles[]): HeadAngles {
  let yaw = 0;
  let pitch = 0;
  let roll = 0;
  for (const sample of samples) {
    yaw += sample.yaw;
    pitch += sample.pitch;
    roll += sample.roll;
  }
  const n = samples.length || 1;
  return { yaw: yaw / n, pitch: pitch / n, roll: roll / n };
}

/** Converts a raw (camera-space) angle into preview (interaction) space. */
function toPreview(angles: HeadAngles, mirrored: boolean): HeadAngles {
  return {
    yaw: mirrored ? -angles.yaw : angles.yaw,
    pitch: angles.pitch,
    roll: mirrored ? -angles.roll : angles.roll,
  };
}

function subtract(a: HeadAngles, b: HeadAngles): HeadAngles {
  return { yaw: a.yaw - b.yaw, pitch: a.pitch - b.pitch, roll: a.roll - b.roll };
}

export function emptyFaceScores(): Record<FaceGestureId, number> {
  const scores = {} as Record<FaceGestureId, number>;
  for (const id of FACE_GESTURES) scores[id] = 0;
  return scores;
}

/** Scores head/blink/mouth gestures from calibrated preview-space angles and blendshapes. */
export function scoreFace(input: {
  angles: HeadAngles;
  calibrated: boolean;
  blink: number;
  mouthOpen: number;
}): Record<FaceGestureId, number> {
  const scores = emptyFaceScores();
  if (input.calibrated) {
    const { yaw, pitch, roll } = input.angles;
    scores.head_turn_right = remap01(yaw, HEAD_DEAD_ZONE.yaw, HEAD_DEAD_ZONE.yaw + HEAD_SPAN.yaw);
    scores.head_turn_left = remap01(-yaw, HEAD_DEAD_ZONE.yaw, HEAD_DEAD_ZONE.yaw + HEAD_SPAN.yaw);
    scores.head_look_down = remap01(pitch, HEAD_DEAD_ZONE.pitch, HEAD_DEAD_ZONE.pitch + HEAD_SPAN.pitch);
    scores.head_look_up = remap01(-pitch, HEAD_DEAD_ZONE.pitch, HEAD_DEAD_ZONE.pitch + HEAD_SPAN.pitch);
    scores.head_tilt_right = remap01(roll, HEAD_DEAD_ZONE.roll, HEAD_DEAD_ZONE.roll + HEAD_SPAN.roll);
    scores.head_tilt_left = remap01(-roll, HEAD_DEAD_ZONE.roll, HEAD_DEAD_ZONE.roll + HEAD_SPAN.roll);
  }
  scores.blink = remap01(clamp01(input.blink), BLINK_RANGE.min, BLINK_RANGE.full);
  scores.mouth_open = remap01(clamp01(input.mouthOpen), MOUTH_RANGE.min, MOUTH_RANGE.full);
  return scores;
}

export interface FaceUpdate {
  track: FaceTrack;
  calibration: HeadCalibrationState;
  transitions: GestureTransition<FaceGestureId>[];
  detected: boolean;
  /** True only on the frame where a previously detected face disappears. */
  lost: boolean;
}

/**
 * Pure-TS face pipeline: head orientation relative to a neutral calibration,
 * dead-zone gating, blink/mouth scores, and a hysteresis state machine.
 * Never infers identity, emotion, or attention.
 */
export class FaceTracker {
  private machine: GestureStateMachine<FaceGestureId>;
  private mirrored = true;
  private neutralRaw: HeadAngles | null = null;
  private calibrating = false;
  private calibrationStart = 0;
  private calibrationSamples: HeadAngles[] = [];
  private wasDetected = false;
  private lastTimestamp = 0;

  constructor(config: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.machine = new GestureStateMachine<FaceGestureId>(config, FACE_GESTURES);
  }

  setConfig(config: GestureConfig): void {
    this.machine.setConfig(config);
  }

  setMirrored(mirrored: boolean): void {
    this.mirrored = mirrored;
  }

  /** Starts collecting neutral-pose samples for CALIBRATION_MS. */
  startCalibration(timestampMs: number): void {
    this.calibrating = true;
    this.calibrationStart = timestampMs;
    this.calibrationSamples = [];
  }

  /** Sets the neutral pose directly (for saved calibration presets). */
  setNeutral(neutralRaw: HeadAngles | null): void {
    this.neutralRaw = neutralRaw ? { ...neutralRaw } : null;
    this.calibrating = false;
    this.calibrationSamples = [];
  }

  getNeutral(): HeadAngles | null {
    return this.neutralRaw ? { ...this.neutralRaw } : null;
  }

  private calibrationState(timestampMs: number): HeadCalibrationState {
    const elapsed = Math.max(0, timestampMs - this.calibrationStart);
    if (this.calibrating) {
      return {
        status: "calibrating" satisfies CalibrationStatus,
        progress: clamp01(elapsed / CALIBRATION_MS),
        remainingMs: Math.max(0, CALIBRATION_MS - elapsed),
      };
    }
    return {
      status: this.neutralRaw ? "calibrated" : "uncalibrated",
      progress: this.neutralRaw ? 1 : 0,
      remainingMs: 0,
    };
  }

  getCalibration(timestampMs: number = this.lastTimestamp): HeadCalibrationState {
    return this.calibrationState(timestampMs);
  }

  update(frame: FaceFrame | null, timestampMs: number): FaceUpdate {
    this.lastTimestamp = timestampMs;
    const transitions: GestureTransition<FaceGestureId>[] = [];

    if (!frame) {
      if (this.calibrating) {
        const elapsed = timestampMs - this.calibrationStart;
        if (elapsed >= CALIBRATION_MS && this.calibrationSamples.length >= MIN_CALIBRATION_SAMPLES) {
          this.neutralRaw = meanAngles(this.calibrationSamples);
          this.calibrating = false;
          this.calibrationSamples = [];
        }
      }
      transitions.push(...this.machine.cancel(timestampMs));
      const lost = this.wasDetected;
      this.wasDetected = false;
      const state = this.machine.getState();
      const calibrated = this.neutralRaw !== null;
      const neutralPreview = this.neutralRaw ? toPreview(this.neutralRaw, this.mirrored) : null;
      return {
        track: {
          detected: false,
          angles: { ...NO_ANGLES },
          rawAngles: { ...NO_ANGLES },
          neutral: neutralPreview,
          calibrated,
          blink: 0,
          mouthOpen: 0,
          center: null,
          scores: emptyFaceScores(),
          state: state.state,
          gestureId: null,
          gestureScore: 0,
        },
        calibration: this.calibrationState(timestampMs),
        transitions,
        detected: false,
        lost,
      };
    }

    this.wasDetected = true;
    const rawRaw = anglesFromMatrix(frame.transformationMatrix) ?? { ...NO_ANGLES };

    if (this.calibrating) {
      this.calibrationSamples.push(rawRaw);
      const elapsed = timestampMs - this.calibrationStart;
      if (elapsed >= CALIBRATION_MS && this.calibrationSamples.length >= MIN_CALIBRATION_SAMPLES) {
        this.neutralRaw = meanAngles(this.calibrationSamples);
        this.calibrating = false;
        this.calibrationSamples = [];
      }
    }

    const previewRaw = toPreview(rawRaw, this.mirrored);
    const neutralPreview = this.neutralRaw ? toPreview(this.neutralRaw, this.mirrored) : null;
    const relative = neutralPreview ? subtract(previewRaw, neutralPreview) : { ...NO_ANGLES };
    const calibrated = neutralPreview !== null;
    const blink = clamp01((frame.blendshapes.eyeBlinkLeft + frame.blendshapes.eyeBlinkRight) / 2);
    const mouthOpen = clamp01(frame.blendshapes.jawOpen);

    const scores = scoreFace({ angles: relative, calibrated, blink, mouthOpen });
    transitions.push(...this.machine.update(scores, timestampMs));
    const state = this.machine.getState();

    const nose = frame.landmarks[1] ?? null;
    const center = nose ? { x: nose.x, y: nose.y, z: nose.z } : null;

    return {
      track: {
        detected: true,
        angles: relative,
        rawAngles: previewRaw,
        neutral: neutralPreview,
        calibrated,
        blink,
        mouthOpen,
        center,
        scores,
        state: state.state,
        gestureId: state.gestureId,
        gestureScore: state.score,
      },
      calibration: this.calibrationState(timestampMs),
      transitions,
      detected: true,
      lost: false,
    };
  }

  /** Cancels active face gestures (modality off, camera stop, tab hidden). */
  cancelAll(timestampMs: number): { transitions: GestureTransition<FaceGestureId>[]; wasDetected: boolean } {
    const transitions = this.machine.cancel(timestampMs);
    const wasDetected = this.wasDetected;
    this.wasDetected = false;
    return { transitions, wasDetected };
  }
}
