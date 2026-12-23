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

export const POSE_LABELS: Record<HandPoseId, string> = {
  open_palm: "Open Palm",
  closed_fist: "Closed Fist",
  index_point: "Index Point",
  pinch: "Pinch",
  peace: "Peace",
  thumb_up: "Thumb Up",
  thumb_down: "Thumb Down",
};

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
  scores: PoseScores;
  state: GestureLifecycle;
  gestureId: HandPoseId | null;
  gestureScore: number;
}
