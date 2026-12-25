import type { FaceFrame, HandFrame, PoseFrame } from "../gesture/types";

export type Delegate = "GPU" | "CPU";

/** Modalities that can be enabled on demand in the worker. Hand is always on. */
export type OptionalModality = "face" | "pose";

export type ModalitiesConfig = Record<OptionalModality, boolean>;

export type ModalityLoadStatus = "loading" | "ready" | "error" | "unloaded";

export type MainToWorker =
  | { type: "INIT"; baseUrl: string; preferredDelegate: Delegate }
  | { type: "SET_MODALITIES"; modalities: ModalitiesConfig }
  | { type: "SET_QUALITY"; poseEveryN: number }
  | { type: "DETECT"; frame: ImageBitmap; timestamp: number };

export type WorkerToMain =
  | { type: "READY"; delegate: Delegate; loadMs: number }
  | {
      type: "MODALITY_STATUS";
      modality: OptionalModality;
      status: ModalityLoadStatus;
      delegate?: Delegate;
      loadMs?: number;
      message?: string;
    }
  | {
      type: "RESULT";
      hands: HandFrame[];
      face: FaceFrame | null;
      pose: PoseFrame | null;
      timestamp: number;
      inferMs: number;
      delegate: Delegate;
    }
  | { type: "ERROR"; message: string; fatal: boolean };

export interface VisionInitResult {
  delegate: Delegate;
  loadMs: number;
}

export interface ModalityStatusEvent {
  modality: OptionalModality;
  status: ModalityLoadStatus;
  delegate?: Delegate;
  loadMs?: number;
  message?: string;
}

export interface VisionResult {
  hands: HandFrame[];
  face: FaceFrame | null;
  pose: PoseFrame | null;
  timestamp: number;
  inferMs: number;
  delegate: Delegate;
}
