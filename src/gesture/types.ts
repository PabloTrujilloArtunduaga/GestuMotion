export type Handedness = "Left" | "Right";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** One detected hand as delivered by the vision layer (raw, unmirrored). */
export interface HandFrame {
  /** 21 image-normalized landmarks (x, y in [0,1], z relative). */
  landmarks: Vec3[];
  /** 21 model-estimated world landmarks. Relative only — never metric depth. */
  world: Vec3[];
  handedness: Handedness;
  /** Detection confidence 0..1. */
  score: number;
}

/* ---------- Static hand poses ---------- */

export type HandPoseId =
  | "open_palm"
  | "closed_fist"
  | "index_point"
  | "pinch"
  | "peace"
  | "thumb_up"
  | "thumb_down";

export const HAND_POSES: readonly HandPoseId[] = [
  "open_palm",
  "closed_fist",
  "index_point",
  "pinch",
  "peace",
  "thumb_up",
  "thumb_down",
];

/* ---------- Dynamic motions ---------- */

export type DynamicHandGestureId =
  | "swipe_left"
  | "swipe_right"
  | "swipe_up"
  | "swipe_down"
  | "push"
  | "pull"
  | "circle_cw"
  | "circle_ccw";

export const DYNAMIC_HAND_GESTURES: readonly DynamicHandGestureId[] = [
  "swipe_left",
  "swipe_right",
  "swipe_up",
  "swipe_down",
  "push",
  "pull",
  "circle_cw",
  "circle_ccw",
];

export type TwoHandGestureId = "two_hand_spread" | "two_hand_pinch";

export const TWO_HAND_GESTURES: readonly TwoHandGestureId[] = [
  "two_hand_spread",
  "two_hand_pinch",
];

export type DynamicGestureId = DynamicHandGestureId | TwoHandGestureId;

/* ---------- Face gestures ---------- */

export type FaceGestureId =
  | "head_turn_left"
  | "head_turn_right"
  | "head_look_up"
  | "head_look_down"
  | "head_tilt_left"
  | "head_tilt_right"
  | "blink"
  | "mouth_open";

export const FACE_GESTURES: readonly FaceGestureId[] = [
  "head_turn_left",
  "head_turn_right",
  "head_look_up",
  "head_look_down",
  "head_tilt_left",
  "head_tilt_right",
  "blink",
  "mouth_open",
];

/* ---------- Body / pose gestures ---------- */

export type PoseGestureId = "arm_raise_left" | "arm_raise_right" | "lean_left" | "lean_right";

export const POSE_GESTURES: readonly PoseGestureId[] = [
  "arm_raise_left",
  "arm_raise_right",
  "lean_left",
  "lean_right",
];

/* ---------- Multi-modal combinators ---------- */

export type CombinatorGestureId = "combo_tilt_pinch" | "combo_raised_palm";

export const COMBINATOR_GESTURES: readonly CombinatorGestureId[] = [
  "combo_tilt_pinch",
  "combo_raised_palm",
];

export type GestureId = HandPoseId | DynamicGestureId | FaceGestureId | PoseGestureId | CombinatorGestureId;

export const ALL_GESTURES: readonly GestureId[] = [
  ...HAND_POSES,
  ...DYNAMIC_HAND_GESTURES,
  ...TWO_HAND_GESTURES,
  ...FACE_GESTURES,
  ...POSE_GESTURES,
  ...COMBINATOR_GESTURES,
];

export const GESTURE_LABELS: Record<GestureId, string> = {
  open_palm: "Open Palm",
  closed_fist: "Closed Fist",
  index_point: "Index Point",
  pinch: "Pinch",
  peace: "Peace",
  thumb_up: "Thumb Up",
  thumb_down: "Thumb Down",
  swipe_left: "Swipe Left",
  swipe_right: "Swipe Right",
  swipe_up: "Swipe Up",
  swipe_down: "Swipe Down",
  push: "Push",
  pull: "Pull",
  circle_cw: "Circle CW",
  circle_ccw: "Circle CCW",
  two_hand_spread: "Two-Hand Spread",
  two_hand_pinch: "Two-Hand Pinch",
  head_turn_left: "Head Turn Left",
  head_turn_right: "Head Turn Right",
  head_look_up: "Look Up",
  head_look_down: "Look Down",
  head_tilt_left: "Head Tilt Left",
  head_tilt_right: "Head Tilt Right",
  blink: "Blink",
  mouth_open: "Mouth Open",
  arm_raise_left: "Arm Raise Left",
  arm_raise_right: "Arm Raise Right",
  lean_left: "Lean Left",
  lean_right: "Lean Right",
  combo_tilt_pinch: "Tilt + Pinch",
  combo_raised_palm: "Raised Arm + Open Palm",
};

export function isGestureId(value: string): value is GestureId {
  return (ALL_GESTURES as readonly string[]).includes(value);
}

/** All gesture ids initialized to 0. */
export type GestureScores = Record<GestureId, number>;

export function emptyGestureScores(): GestureScores {
  const scores = {} as GestureScores;
  for (const id of ALL_GESTURES) scores[id] = 0;
  return scores;
}

/* ---------- Features & tracks ---------- */

export interface HandFeatures {
  /** Per-finger extension: 0 = curled, 1 = fully extended. */
  extension: {
    thumb: number;
    index: number;
    middle: number;
    ring: number;
    pinky: number;
  };
  /** Thumb-tip to index-tip distance, normalized by palm scale (1 = wrist→middle MCP). */
  pinchDistance: number;
  /** Continuous pinch confidence 0..1 derived from pinchDistance. */
  pinchScore: number;
  /** Thumb tip offset along Y relative to wrist, signed (+up) and palm-scaled. */
  thumbVertical: number;
}

export type PoseScores = Record<HandPoseId, number>;

export type GestureLifecycle = "idle" | "candidate" | "active" | "cooldown";

export interface HandTrack {
  handedness: Handedness;
  score: number;
  /** Smoothed image-normalized landmarks for rendering and pointer mapping. */
  landmarks: Vec3[];
  /** Smoothed normalized world landmarks: wrist at origin, palm scale = 1. */
  world: Vec3[];
  features: HandFeatures;
  scores: GestureScores;
  state: GestureLifecycle;
  gestureId: GestureId | null;
  gestureScore: number;
}

export interface TwoHandTrack {
  state: GestureLifecycle;
  gestureId: TwoHandGestureId | null;
  gestureScore: number;
  scores: Record<TwoHandGestureId, number>;
}

/* ---------- Face (head pose, blink, mouth) ---------- */

/** Only the blendshapes GestuMotion uses. Never used to infer emotion or identity. */
export interface FaceBlendshapes {
  eyeBlinkLeft: number;
  eyeBlinkRight: number;
  jawOpen: number;
}

/** One detected face as delivered by the vision layer (raw, unmirrored). */
export interface FaceFrame {
  /** Image-normalized landmarks (478 points when delivered by MediaPipe). */
  landmarks: Vec3[];
  blendshapes: FaceBlendshapes;
  /** 4x4 column-major facial transformation matrix, when available. */
  transformationMatrix?: number[];
  score: number;
}

/** Head orientation in degrees, expressed in preview (interaction) space. */
export interface HeadAngles {
  /** Positive = nose moves toward preview right. */
  yaw: number;
  /** Positive = looking down. */
  pitch: number;
  /** Positive = top of the head tilts toward preview right. */
  roll: number;
}

export type CalibrationStatus = "uncalibrated" | "calibrating" | "calibrated";

export interface HeadCalibrationState {
  status: CalibrationStatus;
  /** 0..1 */
  progress: number;
  remainingMs: number;
}

export interface FaceTrack {
  detected: boolean;
  /** Angles relative to the calibrated neutral pose (raw values when uncalibrated). */
  angles: HeadAngles;
  rawAngles: HeadAngles;
  neutral: HeadAngles | null;
  calibrated: boolean;
  /** 0..1, mean of both eye blink blendshapes. */
  blink: number;
  /** 0..1, jawOpen blendshape. */
  mouthOpen: number;
  /** Nose tip in raw image coordinates, when landmarks are available. */
  center: Vec3 | null;
  scores: Record<FaceGestureId, number>;
  state: GestureLifecycle;
  gestureId: FaceGestureId | null;
  gestureScore: number;
}

/* ---------- Body / pose ---------- */

export interface PoseLandmark extends Vec3 {
  /** 0..1 model confidence that the landmark is visible. */
  visibility: number;
}

/** One detected body as delivered by the vision layer (raw, unmirrored). */
export interface PoseFrame {
  /** 33 image-normalized landmarks with visibility scores. */
  landmarks: PoseLandmark[];
  /** 33 model-estimated world landmarks. Relative only — never metric depth. */
  world: Vec3[];
  score: number;
}

export interface PoseTrack {
  detected: boolean;
  /** Arm elevation score per side (0..1). */
  armRaise: { left: number; right: number };
  /** Shoulder inclination score per side (0..1). */
  lean: { left: number; right: number };
  /** Midpoint between the shoulders in raw image coordinates. */
  center: Vec3 | null;
  scores: Record<PoseGestureId, number>;
  state: GestureLifecycle;
  gestureId: PoseGestureId | null;
  gestureScore: number;
}
