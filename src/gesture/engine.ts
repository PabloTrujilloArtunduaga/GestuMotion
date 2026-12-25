import { extractFeatures } from "./features";
import { MotionTracker, TwoHandMotionTracker } from "./motions";
import { normalizeHand } from "./normalize";
import { DEFAULT_SMOOTHING, Vec3OneEuroFilter } from "./oneEuro";
import type { OneEuroParams } from "./oneEuro";
import { scoreHandPoses } from "./poses";
import { DEFAULT_GESTURE_CONFIG, GestureStateMachine } from "./stateMachine";
import type { GestureConfig, GestureMachineState, GestureTransition } from "./stateMachine";
import {
  DYNAMIC_HAND_GESTURES,
  HAND_POSES,
  TWO_HAND_GESTURES,
  emptyGestureScores,
} from "./types";
import type {
  DynamicHandGestureId,
  GestureId,
  GestureLifecycle,
  GestureScores,
  HandPoseId,
  Handedness,
  HandFrame,
  HandTrack,
  TwoHandGestureId,
  TwoHandTrack,
  Vec3,
} from "./types";

export type TransitionHandedness = Handedness | "Both";

export interface EngineResult {
  timestamp: number;
  hands: HandTrack[];
  twoHand: TwoHandTrack;
  transitions: Array<{ handedness: TransitionHandedness; transition: GestureTransition }>;
  handsDetected: Handedness[];
  handsLost: Handedness[];
}

interface HandTracker {
  imageFilter: Vec3OneEuroFilter;
  worldFilter: Vec3OneEuroFilter;
  /** Static poses and dynamic motions run on separate state machines so a swipe
   *  can trigger while the hand holds a pose (for example an open palm). */
  poseMachine: GestureStateMachine<HandPoseId>;
  motionMachine: GestureStateMachine<DynamicHandGestureId>;
  motions: MotionTracker;
}

const LANDMARK_COUNT = 21;
const PALM_INDICES = [0, 5, 9, 13, 17];

interface PrimaryState {
  state: GestureLifecycle;
  gestureId: GestureId | null;
  score: number;
}

/** Picks the single gesture shown in the HUD from the two per-hand machines. */
function primaryState(
  pose: GestureMachineState<HandPoseId>,
  motion: GestureMachineState<DynamicHandGestureId>,
): PrimaryState {
  if (motion.state === "active" && motion.gestureId) {
    return { state: "active", gestureId: motion.gestureId, score: motion.score };
  }
  if (pose.state === "active" && pose.gestureId) {
    return { state: "active", gestureId: pose.gestureId, score: pose.score };
  }
  const candidates: PrimaryState[] = [];
  if (motion.state === "candidate" && motion.gestureId) {
    candidates.push({ state: "candidate", gestureId: motion.gestureId, score: motion.score });
  }
  if (pose.state === "candidate" && pose.gestureId) {
    candidates.push({ state: "candidate", gestureId: pose.gestureId, score: pose.score });
  }
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0];
  }
  if (pose.state === "cooldown" || motion.state === "cooldown") {
    const poseScore = pose.state === "cooldown" ? pose.score : 0;
    const motionScore = motion.state === "cooldown" ? motion.score : 0;
    return { state: "cooldown", gestureId: null, score: Math.max(poseScore, motionScore) };
  }
  return { state: "idle", gestureId: null, score: Math.max(pose.score, motion.score) };
}

function palmCenter(landmarks: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  let count = 0;
  for (const index of PALM_INDICES) {
    const point = landmarks[index];
    if (!point) continue;
    x += point.x;
    y += point.y;
    z += point.z;
    count += 1;
  }
  return count ? { x: x / count, y: y / count, z: z / count } : { x: 0.5, y: 0.5, z: 0 };
}

/**
 * Pure TypeScript gesture pipeline:
 * raw hand frames → normalize → One Euro smooth → features → pose + motion scores
 * → hysteresis state machine. No DOM, React, MediaPipe, or 3D imports.
 */
export class GestureEngine {
  private readonly trackers = new Map<Handedness, HandTracker>();
  private readonly twoHandMotion = new TwoHandMotionTracker();
  private twoHandMachine = new GestureStateMachine<TwoHandGestureId>(
    DEFAULT_GESTURE_CONFIG,
    TWO_HAND_GESTURES,
  );
  private smoothing: OneEuroParams = DEFAULT_SMOOTHING;
  private mirroredX = true;

  constructor(private gestureConfig: GestureConfig = DEFAULT_GESTURE_CONFIG) {}

  setSmoothing(params: OneEuroParams): void {
    this.smoothing = params;
    for (const tracker of this.trackers.values()) {
      tracker.imageFilter.setParams(params);
      tracker.worldFilter.setParams(params);
    }
  }

  setGestureConfig(config: GestureConfig): void {
    this.gestureConfig = config;
    for (const tracker of this.trackers.values()) {
      tracker.poseMachine.setConfig(config);
      tracker.motionMachine.setConfig(config);
    }
    this.twoHandMachine.setConfig(config);
  }

  /**
   * Swipe left/right and circle direction follow the user-facing preview space.
   * With mirroring on (default), raw image x is flipped so directions match the
   * mirrored preview. Pose detection itself is mirror-invariant.
   */
  setMirrored(mirrored: boolean): void {
    if (this.mirroredX === mirrored) return;
    this.mirroredX = mirrored;
    for (const tracker of this.trackers.values()) tracker.motions.reset();
  }

  private createTracker(): HandTracker {
    return {
      imageFilter: new Vec3OneEuroFilter(this.smoothing, LANDMARK_COUNT),
      worldFilter: new Vec3OneEuroFilter(this.smoothing, LANDMARK_COUNT),
      poseMachine: new GestureStateMachine<HandPoseId>(this.gestureConfig, HAND_POSES),
      motionMachine: new GestureStateMachine<DynamicHandGestureId>(
        this.gestureConfig,
        DYNAMIC_HAND_GESTURES,
      ),
      motions: new MotionTracker(),
    };
  }

  private palmInInteractionSpace(landmarks: readonly Vec3[]): Vec3 {
    const center = palmCenter(landmarks);
    return { x: this.mirroredX ? 1 - center.x : center.x, y: center.y, z: center.z };
  }

  process(frames: readonly HandFrame[], timestampMs: number): EngineResult {
    const tSec = timestampMs / 1000;
    const transitions: EngineResult["transitions"] = [];
    const handsDetected: Handedness[] = [];
    const handsLost: Handedness[] = [];
    const hands: HandTrack[] = [];
    const seen = new Set<Handedness>();

    for (const frame of frames) {
      if (seen.has(frame.handedness)) continue;
      if (frame.landmarks.length < LANDMARK_COUNT || frame.world.length < LANDMARK_COUNT) continue;
      seen.add(frame.handedness);

      let tracker = this.trackers.get(frame.handedness);
      if (!tracker) {
        tracker = this.createTracker();
        this.trackers.set(frame.handedness, tracker);
        handsDetected.push(frame.handedness);
      }

      // 1. Image-space smoothing for display, pointer mapping, and motion tracking.
      const smoothedImage = tracker.imageFilter.filterPoints(frame.landmarks, tSec);
      // 2. Normalize world landmarks (origin = wrist, palm scale = 1), then smooth.
      const normalizedWorld = normalizeHand(frame.world);
      const smoothedWorld = tracker.worldFilter.filterPoints(normalizedWorld.points, tSec);
      // 3. Features + static pose scores.
      const features = extractFeatures(smoothedImage, smoothedWorld);
      const poseScores = scoreHandPoses(features);
      // 4. Dynamic motion scores from the ring buffer.
      const palm = this.palmInInteractionSpace(smoothedImage);
      const span = Math.hypot(
        smoothedImage[0].x - smoothedImage[9].x,
        smoothedImage[0].y - smoothedImage[9].y,
      );
      tracker.motions.addSample(palm.x, palm.y, palm.z, span, timestampMs);
      const dynamicScores = tracker.motions.score();

      const combined: GestureScores = emptyGestureScores();
      for (const id of HAND_POSES) combined[id] = poseScores[id];
      for (const id of DYNAMIC_HAND_GESTURES) combined[id] = dynamicScores[id];

      // 5. Hysteresis state machines: static poses and dynamic motions each keep
      //    their own lifecycle, so both events can fire during one movement.
      for (const transition of tracker.poseMachine.update(poseScores, timestampMs)) {
        transitions.push({ handedness: frame.handedness, transition });
      }
      for (const transition of tracker.motionMachine.update(dynamicScores, timestampMs)) {
        transitions.push({ handedness: frame.handedness, transition });
      }
      const primary = primaryState(tracker.poseMachine.getState(), tracker.motionMachine.getState());

      hands.push({
        handedness: frame.handedness,
        score: frame.score,
        landmarks: smoothedImage,
        world: smoothedWorld,
        features,
        scores: combined,
        state: primary.state,
        gestureId: primary.gestureId,
        gestureScore: primary.score,
      });
    }

    // Tracking loss: cancel active gestures (never emit "completed").
    for (const [handedness, tracker] of this.trackers) {
      if (seen.has(handedness)) continue;
      for (const transition of tracker.poseMachine.cancel(timestampMs)) {
        transitions.push({ handedness, transition });
      }
      for (const transition of tracker.motionMachine.cancel(timestampMs)) {
        transitions.push({ handedness, transition });
      }
      this.trackers.delete(handedness);
      handsLost.push(handedness);
    }

    const twoHand = this.updateTwoHand(hands, timestampMs, transitions);

    return { timestamp: timestampMs, hands, twoHand, transitions, handsDetected, handsLost };
  }

  private updateTwoHand(
    hands: readonly HandTrack[],
    timestampMs: number,
    transitions: EngineResult["transitions"],
  ): TwoHandTrack {
    if (hands.length >= 2) {
      const a = this.palmInInteractionSpace(hands[0].landmarks);
      const b = this.palmInInteractionSpace(hands[1].landmarks);
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      this.twoHandMotion.addSample(distance, timestampMs);
      const motionScores = this.twoHandMotion.score();
      const combined: Record<string, number> = {
        two_hand_spread: motionScores.two_hand_spread,
        two_hand_pinch: motionScores.two_hand_pinch,
      };
      for (const transition of this.twoHandMachine.update(combined, timestampMs)) {
        transitions.push({ handedness: "Both", transition });
      }
      const state = this.twoHandMachine.getState();
      return {
        state: state.state,
        gestureId: state.gestureId,
        gestureScore: state.score,
        scores: motionScores,
      };
    }

    for (const transition of this.twoHandMachine.cancel(timestampMs)) {
      transitions.push({ handedness: "Both", transition });
    }
    this.twoHandMotion.reset();
    const state = this.twoHandMachine.getState();
    return {
      state: state.state,
      gestureId: state.gestureId,
      gestureScore: state.score,
      scores: { two_hand_spread: 0, two_hand_pinch: 0 },
    };
  }

  /** Cancel every active/candidate gesture (camera stop, tab hidden, experience switch). */
  cancelAll(timestampMs: number): EngineResult["transitions"] {
    const transitions: EngineResult["transitions"] = [];
    for (const [handedness, tracker] of this.trackers) {
      for (const transition of tracker.poseMachine.cancel(timestampMs)) {
        transitions.push({ handedness, transition });
      }
      for (const transition of tracker.motionMachine.cancel(timestampMs)) {
        transitions.push({ handedness, transition });
      }
      tracker.imageFilter.reset();
      tracker.worldFilter.reset();
      tracker.motions.reset();
    }
    this.trackers.clear();
    for (const transition of this.twoHandMachine.cancel(timestampMs)) {
      transitions.push({ handedness: "Both", transition });
    }
    this.twoHandMotion.reset();
    return transitions;
  }
}
