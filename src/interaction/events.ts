export type Modality = "hand" | "face" | "pose" | "system";

export type InteractionEventType =
  | "GESTURE_STARTED"
  | "GESTURE_UPDATED"
  | "GESTURE_COMPLETED"
  | "GESTURE_CANCELLED"
  | "HAND_DETECTED"
  | "HAND_LOST"
  | "FACE_DETECTED"
  | "FACE_LOST"
  | "POSE_DETECTED"
  | "POSE_LOST"
  | "TRACKING_CONFIDENCE_CHANGED"
  | "ACTION_TRIGGERED";

export type GestureLifecycleState = "idle" | "candidate" | "active" | "cancelled" | "completed";

export interface NormalizedPoint {
  /** 0..1, mirrored according to the user setting. */
  x: number;
  /** 0..1. */
  y: number;
  /** Model-estimated relative depth only — NOT metric distance. */
  z?: number;
}

export interface InteractionEvent<TPayload = Record<string, unknown>> {
  id: string;
  type: InteractionEventType;
  /** performance.now() timestamp. */
  timestamp: number;
  source: Modality;
  handedness?: "Left" | "Right" | "Both";
  gestureId?: string;
  actionId?: string;
  coordinates?: NormalizedPoint;
  /** 0..1 confidence. */
  confidence: number;
  state: GestureLifecycleState;
  payload?: TPayload;
}
