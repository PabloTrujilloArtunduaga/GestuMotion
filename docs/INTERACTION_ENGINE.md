# Interaction Engine

The Interaction Engine (`src/interaction/`) decouples **experiences** from **computer vision internals**. No experience ever imports `@mediapipe/tasks-vision`.

## 1. Canonical Event Contract

```ts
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
  x: number; // 0..1 (mirrored according to user setting)
  y: number; // 0..1
  z?: number; // model-estimated relative depth ONLY (not metric)
}

export interface InteractionEvent<TPayload = Record<string, unknown>> {
  id: string;
  type: InteractionEventType;
  timestamp: number; // performance.now()
  source: Modality;
  handedness?: "Left" | "Right" | "Both";
  gestureId?: string; // e.g., "pinch", "swipe_left", "head_tilt_right"
  actionId?: string; // resolved via ActionMapper, e.g., "canvas.clear"
  coordinates?: NormalizedPoint;
  confidence: number; // 0..1
  state: GestureLifecycleState;
  payload?: TPayload;
}
```

## 2. Event Lifecycle & Cancellation Semantics

- **`GESTURE_STARTED`:** Fired once when state transitions `CANDIDATE → ACTIVE`.
- **`GESTURE_UPDATED`:** Fired while `ACTIVE` (payload carries delta movement, pinch ratio, scale factor).
- **`GESTURE_COMPLETED`:** Fired on clean user release after satisfying hold criteria (e.g., pinch release, swipe completion).
- **`GESTURE_CANCELLED`:** Fired on tracking loss (`HAND_LOST`), tab hidden (`visibilitychange`), camera stop, or experience switch. Experiences **must** abort transient actions cleanly (e.g., drop preview without committing stroke/click).

## 3. Event Bus Design
- Lightweight typed pub/sub (`eventBus.on(type, handler)` returning unsubscribe function).
- **Zero React coupling:** High-frequency `GESTURE_UPDATED` events never call `setState`. Experiences consume them directly in mutable refs or imperative handlers.
- A separate throttled adapter (`≤ 10 Hz`) forwards compact HUD summaries to Zustand.

## 4. Action Mapper
Maps `{ modality, gestureId }` → `{ actionId, experienceScope, enabled }` from user configuration stored locally. Includes conflict detection when two gestures bind to the same destructive action or one gesture binds ambiguously within the same experience scope.
