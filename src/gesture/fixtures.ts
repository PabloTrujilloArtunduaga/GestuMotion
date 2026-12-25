import { GestureEngine } from "./engine";
import type { EngineResult, TransitionHandedness } from "./engine";
import { MultimodalEngine } from "./multimodal";
import type { MultiSource, SourceTransition } from "./multimodal";
import type { GestureTransition, GestureTransitionType } from "./stateMachine";
import type {
  FaceFrame,
  GestureId,
  Handedness,
  HandFrame,
  PoseFrame,
  PoseLandmark,
  Vec3,
} from "./types";

import circleCcw from "./__fixtures__/circle_ccw.json";
import circleCw from "./__fixtures__/circle_cw.json";
import fistToPalm from "./__fixtures__/fist_to_palm_transition.json";
import headBlinkMouth from "./__fixtures__/head_blink_mouth.json";
import headTiltDeadzone from "./__fixtures__/head_tilt_deadzone.json";
import jitteryPinch from "./__fixtures__/jittery_pinch_noise.json";
import openPalmSteady from "./__fixtures__/open_palm_steady.json";
import pinchHoldRelease from "./__fixtures__/pinch_hold_release.json";
import poseAccuracy from "./__fixtures__/pose_accuracy.json";
import poseArmVisibilityDrop from "./__fixtures__/pose_arm_visibility_drop.json";
import poseLeanLeft from "./__fixtures__/pose_lean_left.json";
import swipeDown from "./__fixtures__/swipe_down_fast.json";
import swipeLeft from "./__fixtures__/swipe_left_fast.json";
import swipeRight from "./__fixtures__/swipe_right_fast.json";
import swipeUp from "./__fixtures__/swipe_up_fast.json";
import trackingLossMidGrab from "./__fixtures__/tracking_loss_mid_grab.json";
import twoHandPinch from "./__fixtures__/two_hand_pinch.json";
import twoHandSpread from "./__fixtures__/two_hand_spread.json";

export interface FixtureHand {
  handedness: Handedness;
  score: number;
  landmarks: [number, number, number][];
  world: [number, number, number][];
}

export interface FixtureFace {
  /** 4x4 column-major facial transformation matrix. */
  matrix: number[];
  blendshapes?: { eyeBlinkLeft?: number; eyeBlinkRight?: number; jawOpen?: number };
  /** Sparse image landmarks keyed by landmark index. */
  landmarks?: Record<string, [number, number, number]>;
  score?: number;
}

export interface FixturePose {
  /** Sparse pose landmarks keyed by index: [x, y, z, visibility]. */
  landmarks: Record<string, [number, number, number, number]>;
  score?: number;
}

export interface FixtureFrame {
  t: number;
  hands: FixtureHand[];
  face?: FixtureFace | null;
  pose?: FixturePose | null;
}

export interface GestureFixture {
  name: string;
  description: string;
  fps: number;
  /** True when trajectories were authored in mirrored preview space. */
  mirrored: boolean;
  /** When set, fixture playback starts neutral head calibration at t = 0. */
  calibrationMs?: number;
  frames: FixtureFrame[];
}

export interface PoseAccuracySegment {
  gesture: string;
  frames: FixtureFrame[];
}

export interface PoseAccuracyFixture {
  description: string;
  fps: number;
  segments: PoseAccuracySegment[];
}

export interface FixtureEvent extends GestureTransition {
  handedness: TransitionHandedness;
}

export interface FixtureRun {
  events: FixtureEvent[];
  results: EngineResult[];
}

export function fixtureFrameToHandFrames(frame: FixtureFrame): HandFrame[] {
  return frame.hands.map((hand) => ({
    landmarks: hand.landmarks.map(([x, y, z]) => ({ x, y, z })),
    world: hand.world.map(([x, y, z]) => ({ x, y, z })),
    handedness: hand.handedness,
    score: hand.score,
  }));
}

export function fixtureFaceToFrame(face: FixtureFace): FaceFrame {
  const landmarks: Vec3[] = [];
  for (const [index, [x, y, z]] of Object.entries(face.landmarks ?? {})) {
    landmarks[Number(index)] = { x, y, z };
  }
  return {
    landmarks,
    blendshapes: {
      eyeBlinkLeft: face.blendshapes?.eyeBlinkLeft ?? 0,
      eyeBlinkRight: face.blendshapes?.eyeBlinkRight ?? 0,
      jawOpen: face.blendshapes?.jawOpen ?? 0,
    },
    transformationMatrix: face.matrix,
    score: face.score ?? 0.99,
  };
}

export function fixturePoseToFrame(pose: FixturePose): PoseFrame {
  const landmarks: PoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0,
  }));
  for (const [index, [x, y, z, visibility]] of Object.entries(pose.landmarks)) {
    landmarks[Number(index)] = { x, y, z, visibility };
  }
  return {
    landmarks,
    world: landmarks.map(({ x, y, z }) => ({ x, y, z })),
    score: pose.score ?? 0.99,
  };
}

export const FIXTURES: GestureFixture[] = [
  openPalmSteady,
  pinchHoldRelease,
  fistToPalm,
  jitteryPinch,
  swipeLeft,
  swipeRight,
  swipeUp,
  swipeDown,
  circleCw,
  circleCcw,
  twoHandSpread,
  twoHandPinch,
  trackingLossMidGrab,
  headTiltDeadzone,
  headBlinkMouth,
  poseArmVisibilityDrop,
  poseLeanLeft,
] as unknown as GestureFixture[];

export const POSE_ACCURACY: PoseAccuracyFixture = poseAccuracy as unknown as PoseAccuracyFixture;

export function getFixture(name: string): GestureFixture | undefined {
  return FIXTURES.find((f) => f.name === name);
}

/** Runs a fixture through a GestureEngine using fixture timestamps (deterministic). */
export function runFixture(fixture: GestureFixture, engine: GestureEngine = new GestureEngine()): FixtureRun {
  engine.setMirrored(fixture.mirrored);
  const events: FixtureEvent[] = [];
  const results: EngineResult[] = [];
  for (const frame of fixture.frames) {
    const result = engine.process(fixtureFrameToHandFrames(frame), frame.t);
    results.push(result);
    for (const { handedness, transition } of result.transitions) {
      events.push({ handedness, ...transition });
    }
  }
  return { events, results };
}

export function eventSummary(events: readonly FixtureEvent[]): string[] {
  return events.map((e) => `${e.handedness}:${e.type}:${e.gestureId as GestureId}`);
}

export function startedGestures(events: readonly FixtureEvent[]): GestureTransition<GestureId>["gestureId"][] {
  return events.filter((e) => e.type === "started").map((e) => e.gestureId);
}

export interface MultimodalFixtureEvent extends SourceTransition {
  /** Fixture frame timestamp in ms. */
  timestamp: number;
}

export interface MultimodalFixtureRun {
  events: MultimodalFixtureEvent[];
  results: ReturnType<MultimodalEngine["process"]>[];
}

/** Runs any fixture (hand, face, body, or mixed) through the MultimodalEngine. */
export function runMultimodalFixture(
  fixture: GestureFixture,
  engine: MultimodalEngine = new MultimodalEngine(),
): MultimodalFixtureRun {
  engine.setMirrored(fixture.mirrored);
  if (fixture.calibrationMs) {
    engine.startHeadCalibration(fixture.frames[0]?.t ?? 0);
  }
  const events: MultimodalFixtureEvent[] = [];
  const results: MultimodalFixtureRun["results"] = [];
  for (const frame of fixture.frames) {
    const result = engine.process(
      {
        hands: fixtureFrameToHandFrames(frame),
        face: frame.face ? fixtureFaceToFrame(frame.face) : null,
        pose: frame.pose ? fixturePoseToFrame(frame.pose) : null,
      },
      frame.t,
    );
    results.push(result);
    for (const transition of result.transitions) {
      events.push({ timestamp: frame.t, ...transition });
    }
  }
  return { events, results };
}

export type { GestureTransitionType, MultiSource };
