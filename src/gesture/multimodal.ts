import { CombinatorTracker } from "./combinators";
import type { CombinatorUpdate } from "./combinators";
import { GestureEngine } from "./engine";
import type { EngineResult, TransitionHandedness } from "./engine";
import { FaceTracker } from "./face";
import type { FaceUpdate } from "./face";
import type { OneEuroParams } from "./oneEuro";
import { PoseTracker } from "./pose";
import type { PoseUpdate } from "./pose";
import { DEFAULT_GESTURE_CONFIG } from "./stateMachine";
import type { GestureConfig, GestureTransition } from "./stateMachine";
import type {
  FaceFrame,
  FaceGestureId,
  GestureId,
  HandFrame,
  HeadCalibrationState,
  PoseFrame,
  PoseGestureId,
} from "./types";

export type MultiSource = "hand" | "face" | "pose" | "combo";

export interface SourceTransition {
  source: MultiSource;
  /** Only set for hand and two-hand transitions. */
  handedness?: TransitionHandedness;
  transition: GestureTransition<GestureId>;
}

export interface ModalityInput {
  hands?: readonly HandFrame[];
  face?: FaceFrame | null;
  pose?: PoseFrame | null;
}

export interface MultimodalResult {
  timestamp: number;
  hand: EngineResult;
  face: FaceUpdate;
  pose: PoseUpdate;
  combinator: CombinatorUpdate;
  /** Every transition from every source in this frame, in evaluation order. */
  transitions: SourceTransition[];
}

export interface CancelResult {
  transitions: SourceTransition[];
  faceWasDetected: boolean;
  poseWasDetected: boolean;
}

function bestHandScores(hand: EngineResult): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const track of hand.hands) {
    for (const [id, value] of Object.entries(track.scores)) {
      if ((scores[id] ?? 0) < value) scores[id] = value;
    }
  }
  return scores;
}

/**
 * Multi-modal orchestrator inside the pure gesture layer:
 * wraps the hand engine plus the face and body trackers and the combinator
 * state machine. No DOM, React, MediaPipe, or 3D imports.
 */
export class MultimodalEngine {
  readonly handEngine: GestureEngine;
  readonly faceTracker: FaceTracker;
  readonly poseTracker: PoseTracker;
  readonly combinatorTracker: CombinatorTracker;

  constructor(gestureConfig: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.handEngine = new GestureEngine(gestureConfig);
    this.faceTracker = new FaceTracker(gestureConfig);
    this.poseTracker = new PoseTracker(gestureConfig);
    this.combinatorTracker = new CombinatorTracker(gestureConfig);
  }

  setSmoothing(params: OneEuroParams): void {
    this.handEngine.setSmoothing(params);
  }

  setGestureConfig(config: GestureConfig): void {
    this.handEngine.setGestureConfig(config);
    this.faceTracker.setConfig(config);
    this.poseTracker.setConfig(config);
    this.combinatorTracker.setConfig(config);
  }

  setMirrored(mirrored: boolean): void {
    this.handEngine.setMirrored(mirrored);
    this.faceTracker.setMirrored(mirrored);
  }

  startHeadCalibration(timestampMs: number): void {
    this.faceTracker.startCalibration(timestampMs);
  }

  setHeadNeutral(neutral: { yaw: number; pitch: number; roll: number } | null): void {
    this.faceTracker.setNeutral(neutral);
  }

  getHeadNeutral(): { yaw: number; pitch: number; roll: number } | null {
    return this.faceTracker.getNeutral();
  }

  getHeadCalibration(timestampMs?: number): HeadCalibrationState {
    return this.faceTracker.getCalibration(timestampMs);
  }

  private wrapHandTransitions(hand: EngineResult): SourceTransition[] {
    return hand.transitions.map(({ handedness, transition }) => ({
      source: "hand",
      handedness,
      transition: transition as GestureTransition<GestureId>,
    }));
  }

  process(input: ModalityInput, timestampMs: number): MultimodalResult {
    const hand = this.handEngine.process(input.hands ?? [], timestampMs);
    const face = this.faceTracker.update(input.face ?? null, timestampMs);
    const pose = this.poseTracker.update(input.pose ?? null, timestampMs);
    const combinator = this.combinatorTracker.update(
      {
        hand: bestHandScores(hand),
        face: face.track.scores,
        pose: pose.track.scores,
      },
      timestampMs,
    );

    const transitions: SourceTransition[] = [
      ...this.wrapHandTransitions(hand),
      ...face.transitions.map((transition) => ({
        source: "face" as const,
        transition: transition as GestureTransition<GestureId>,
      })),
      ...pose.transitions.map((transition) => ({
        source: "pose" as const,
        transition: transition as GestureTransition<GestureId>,
      })),
      ...combinator.transitions.map((transition) => ({
        source: "combo" as const,
        transition: transition as GestureTransition<GestureId>,
      })),
    ];

    return { timestamp: timestampMs, hand, face, pose, combinator, transitions };
  }

  /** Cancels every hand, face, body, and combinator gesture. */
  cancelAll(timestampMs: number): CancelResult {
    const handTransitions = this.handEngine.cancelAll(timestampMs);
    const face = this.faceTracker.cancelAll(timestampMs);
    const pose = this.poseTracker.cancelAll(timestampMs);
    const comb = this.combinatorTracker.cancel(timestampMs);
    const transitions: SourceTransition[] = [
      ...handTransitions.map(({ handedness, transition }) => ({
        source: "hand" as const,
        handedness,
        transition: transition as GestureTransition<GestureId>,
      })),
      ...face.transitions.map((transition) => ({
        source: "face" as const,
        transition: transition as GestureTransition<GestureId>,
      })),
      ...pose.transitions.map((transition) => ({
        source: "pose" as const,
        transition: transition as GestureTransition<GestureId>,
      })),
      ...comb.map((transition) => ({
        source: "combo" as const,
        transition: transition as GestureTransition<GestureId>,
      })),
    ];
    return {
      transitions,
      faceWasDetected: face.wasDetected,
      poseWasDetected: pose.wasDetected,
    };
  }

  /** Cancels face gestures and combinators when the Face modality is disabled. */
  cancelFace(timestampMs: number): { transitions: SourceTransition[]; wasDetected: boolean } {
    const face = this.faceTracker.cancelAll(timestampMs);
    const comb = this.combinatorTracker.cancel(timestampMs);
    return {
      transitions: [
        ...face.transitions.map((transition) => ({
          source: "face" as const,
          transition: transition as GestureTransition<FaceGestureId>,
        })),
        ...comb.map((transition) => ({
          source: "combo" as const,
          transition: transition as GestureTransition<GestureId>,
        })),
      ],
      wasDetected: face.wasDetected,
    };
  }

  /** Cancels body gestures and combinators when the Pose modality is disabled. */
  cancelPose(timestampMs: number): { transitions: SourceTransition[]; wasDetected: boolean } {
    const pose = this.poseTracker.cancelAll(timestampMs);
    const comb = this.combinatorTracker.cancel(timestampMs);
    return {
      transitions: [
        ...pose.transitions.map((transition) => ({
          source: "pose" as const,
          transition: transition as GestureTransition<PoseGestureId>,
        })),
        ...comb.map((transition) => ({
          source: "combo" as const,
          transition: transition as GestureTransition<GestureId>,
        })),
      ],
      wasDetected: pose.wasDetected,
    };
  }
}
