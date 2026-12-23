import type { HandFrame } from "../gesture/types";

export type Delegate = "GPU" | "CPU";

export type MainToWorker =
  | { type: "INIT"; baseUrl: string; preferredDelegate: Delegate }
  | { type: "DETECT"; frame: ImageBitmap; timestamp: number };

export type WorkerToMain =
  | { type: "READY"; delegate: Delegate; loadMs: number }
  | { type: "RESULT"; hands: HandFrame[]; timestamp: number; inferMs: number; delegate: Delegate }
  | { type: "ERROR"; message: string; fatal: boolean };

export interface VisionInitResult {
  delegate: Delegate;
  loadMs: number;
}

export interface VisionResult {
  hands: HandFrame[];
  timestamp: number;
  inferMs: number;
  delegate: Delegate;
}
