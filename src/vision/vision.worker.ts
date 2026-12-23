/// <reference lib="webworker" />
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { HandFrame, Handedness } from "../gesture/types";
import type { Delegate, MainToWorker, WorkerToMain } from "./types";

declare const self: DedicatedWorkerGlobalScope;

let landmarker: HandLandmarker | null = null;
let activeDelegate: Delegate = "GPU";
let initializing: Promise<void> | null = null;

function post(message: WorkerToMain, transfer: Transferable[] = []): void {
  self.postMessage(message, transfer);
}

async function createLandmarker(
  fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  baseUrl: string,
  delegate: Delegate,
): Promise<HandLandmarker> {
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(640, 480) : undefined;
  return HandLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: `${baseUrl}models/hand_landmarker.task`,
      delegate,
    },
    ...(canvas ? { canvas } : {}),
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

async function init(baseUrl: string, preferred: Delegate): Promise<void> {
  const started = performance.now();
  // useModule=true loads the ES-module WASM build, which works inside an ES module worker
  // (classic importScripts is not available there).
  const fileset = await FilesetResolver.forVisionTasks(`${baseUrl}wasm`, true);
  try {
    landmarker = await createLandmarker(fileset, baseUrl, preferred);
    activeDelegate = preferred;
  } catch (gpuError) {
    if (preferred === "CPU") throw gpuError;
    // GPU delegate unavailable in this worker/browser: fall back to CPU safely.
    try {
      landmarker?.close();
    } catch {
      // ignore close errors on a partially initialized task
    }
    landmarker = await createLandmarker(fileset, baseUrl, "CPU");
    activeDelegate = "CPU";
  }
  post({ type: "READY", delegate: activeDelegate, loadMs: performance.now() - started });
}

function toHandFrame(result: ReturnType<HandLandmarker["detectForVideo"]>, index: number): HandFrame | null {
  const landmarks = result.landmarks?.[index];
  const world = result.worldLandmarks?.[index];
  if (!landmarks || !world) return null;
  const category = result.handedness?.[index]?.[0];
  const handedness: Handedness = category?.categoryName === "Left" ? "Left" : "Right";
  return {
    landmarks: landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
    world: world.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
    handedness,
    score: category?.score ?? 0,
  };
}

async function detect(frame: ImageBitmap, timestamp: number): Promise<void> {
  const started = performance.now();
  try {
    if (!landmarker) throw new Error("Hand landmarker is not ready");
    const result = landmarker.detectForVideo(frame, timestamp);
    const hands: HandFrame[] = [];
    const count = result.landmarks?.length ?? 0;
    for (let i = 0; i < count; i += 1) {
      const hand = toHandFrame(result, i);
      if (hand) hands.push(hand);
    }
    post({
      type: "RESULT",
      hands,
      timestamp,
      inferMs: performance.now() - started,
      delegate: activeDelegate,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Vision inference failed";
    post({ type: "ERROR", message, fatal: false });
  } finally {
    // Mandatory cleanup: transferred ImageBitmaps must always be closed.
    frame.close();
  }
}

self.onmessage = (event: MessageEvent<MainToWorker>) => {
  const message = event.data;
  if (message.type === "INIT") {
    if (!initializing) {
      initializing = init(message.baseUrl, message.preferredDelegate).catch((error) => {
        initializing = null;
        const text = error instanceof Error ? error.message : "Failed to load hand model";
        post({ type: "ERROR", message: text, fatal: true });
      });
    }
    return;
  }
  if (message.type === "DETECT") {
    void detect(message.frame, message.timestamp);
  }
};
