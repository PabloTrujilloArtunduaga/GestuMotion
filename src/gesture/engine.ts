import { extractFeatures } from "./features";
import { normalizeHand } from "./normalize";
import { DEFAULT_SMOOTHING, Vec3OneEuroFilter } from "./oneEuro";
import type { OneEuroParams } from "./oneEuro";
import { scoreHandPoses } from "./poses";
import { DEFAULT_GESTURE_CONFIG, GestureStateMachine } from "./stateMachine";
import type { GestureConfig, GestureTransition } from "./stateMachine";
import type { Handedness, HandFrame, HandTrack } from "./types";

export interface EngineResult {
  timestamp: number;
  hands: HandTrack[];
  transitions: Array<{ handedness: Handedness; transition: GestureTransition }>;
  handsDetected: Handedness[];
  handsLost: Handedness[];
}

interface HandTracker {
  imageFilter: Vec3OneEuroFilter;
  worldFilter: Vec3OneEuroFilter;
  machine: GestureStateMachine;
}

const LANDMARK_COUNT = 21;

/**
 * Pure TypeScript gesture pipeline:
 * raw hand frames → normalize → One Euro smooth → features → pose scores → state machine.
 * No DOM, React, MediaPipe, or 3D imports.
 */
export class GestureEngine {
  private readonly trackers = new Map<Handedness, HandTracker>();
  private smoothing: OneEuroParams = DEFAULT_SMOOTHING;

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
    for (const tracker of this.trackers.values()) tracker.machine.setConfig(config);
  }

  private createTracker(): HandTracker {
    return {
      imageFilter: new Vec3OneEuroFilter(this.smoothing, LANDMARK_COUNT),
      worldFilter: new Vec3OneEuroFilter(this.smoothing, LANDMARK_COUNT),
      machine: new GestureStateMachine(this.gestureConfig),
    };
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

      // 1. Image-space smoothing for display and pointer mapping.
      const smoothedImage = tracker.imageFilter.filterPoints(frame.landmarks, tSec);
      // 2. Normalize world landmarks (origin = wrist, palm scale = 1), then smooth.
      const normalizedWorld = normalizeHand(frame.world);
      const smoothedWorld = tracker.worldFilter.filterPoints(normalizedWorld.points, tSec);
      // 3. Features + pose scores.
      const features = extractFeatures(smoothedImage, smoothedWorld);
      const scores = scoreHandPoses(features);
      // 4. State machine.
      const machineTransitions = tracker.machine.update(scores, timestampMs);
      for (const transition of machineTransitions) {
        transitions.push({ handedness: frame.handedness, transition });
      }
      const machineState = tracker.machine.getState();

      hands.push({
        handedness: frame.handedness,
        score: frame.score,
        landmarks: smoothedImage,
        world: smoothedWorld,
        features,
        scores,
        state: machineState.state,
        gestureId: machineState.gestureId,
        gestureScore: machineState.score,
      });
    }

    // Tracking loss: cancel active gestures (never emit "completed").
    for (const [handedness, tracker] of this.trackers) {
      if (seen.has(handedness)) continue;
      const cancelled = tracker.machine.cancel(timestampMs);
      for (const transition of cancelled) {
        transitions.push({ handedness, transition });
      }
      handsLost.push(handedness);
      this.trackers.delete(handedness);
    }

    return { timestamp: timestampMs, hands, transitions, handsDetected, handsLost };
  }

  /** Cancel every active/candidate gesture (camera stop, tab hidden, experience switch). */
  cancelAll(timestampMs: number): Array<{ handedness: Handedness; transition: GestureTransition }> {
    const transitions: Array<{ handedness: Handedness; transition: GestureTransition }> = [];
    for (const [handedness, tracker] of this.trackers) {
      for (const transition of tracker.machine.cancel(timestampMs)) {
        transitions.push({ handedness, transition });
      }
      tracker.imageFilter.reset();
      tracker.worldFilter.reset();
    }
    this.trackers.clear();
    return transitions;
  }
}
