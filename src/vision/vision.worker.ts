/// <reference lib="webworker" />
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";
import type {
  FaceBlendshapes,
  FaceFrame,
  HandFrame,
  Handedness,
  PoseFrame,
  PoseLandmark,
} from "../gesture/types";
import { IdleUnloader } from "./idleUnload";
import type {
  Delegate,
  MainToWorker,
  ModalitiesConfig,
  ModalityLoadStatus,
  OptionalModality,
  WorkerToMain,
} from "./types";

declare const self: DedicatedWorkerGlobalScope;

/**
 * Privacy guard: the MediaPipe tasks bundle contains an optional logger that
 * posts usage events to a Google endpoint on task close and every 60 s.
 * GestuMotion allows zero external runtime requests, so the worker rejects any
 * fetch that does not target the app's own origin before any task is created.
 * All WASM, model, and asset files are self-hosted and stay same-origin.
 */
const nativeFetch = self.fetch.bind(self);
self.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const raw =
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let url: URL;
  try {
    url = new URL(raw, self.location.href);
  } catch {
    return Promise.reject(new Error("Blocked invalid request URL"));
  }
  if (url.origin !== self.location.origin) {
    return Promise.reject(new Error(`Blocked external request to ${url.origin}`));
  }
  return nativeFetch(input, init);
}) as typeof fetch;

type Fileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

/** Close optional Face/Pose landmarkers after this long with no frames. */
export const MODALITY_IDLE_UNLOAD_MS = 30_000;

interface OptionalModelState {
  landmarker: FaceLandmarker | PoseLandmarker | null;
  status: "off" | "loading" | "ready" | "error";
  enabled: boolean;
  delegate: Delegate;
  error: string | null;
  unloader: IdleUnloader | null;
  /** Incremented whenever a load is cancelled so stale loads close themselves. */
  loadToken: number;
}

function createOptionalState(): OptionalModelState {
  return {
    landmarker: null,
    status: "off",
    enabled: false,
    delegate: "GPU",
    error: null,
    unloader: null,
    loadToken: 0,
  };
}

let baseUrl = "";
let preferredDelegate: Delegate = "GPU";
let filesetPromise: Promise<Fileset> | null = null;
let wasmLoaderVersion = 0;
let handLandmarker: HandLandmarker | null = null;
let activeDelegate: Delegate = "GPU";
let initializing: Promise<void> | null = null;
let frameIndex = 0;
/** Run the Pose model every Nth inference tick (adaptive quality). */
let poseEveryN = 2;

const optional: Record<OptionalModality, OptionalModelState> = {
  face: createOptionalState(),
  pose: createOptionalState(),
};

const OPTIONAL_MODALITIES: readonly OptionalModality[] = ["face", "pose"];

function post(message: WorkerToMain, transfer: Transferable[] = []): void {
  self.postMessage(message, transfer);
}

function postStatus(
  modality: OptionalModality,
  status: ModalityLoadStatus,
  extra: { delegate?: Delegate; loadMs?: number; message?: string } = {},
): void {
  post({ type: "MODALITY_STATUS", modality, status, ...extra });
}

function offscreenCanvas(): OffscreenCanvas | undefined {
  return typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(640, 480) : undefined;
}

function getFileset(): Promise<Fileset> {
  if (!filesetPromise) {
    // useModule=true loads the ES-module WASM build, which works inside an ES module worker
    // (classic importScripts is not available there).
    filesetPromise = FilesetResolver.forVisionTasks(`${baseUrl}wasm`, true);
  }
  return filesetPromise;
}

/**
 * MediaPipe clears the global WASM module factory after each task is created.
 * In an ES-module worker a second task would re-import the cached loader module
 * and fail with "ModuleFactory not set.". A unique URL fragment forces a fresh
 * module evaluation per attempt.
 *
 * The loader URL must be absolute. Vite's dev server rewrites dynamic imports
 * of root-relative URLs to add an "?import" query, then refuses to transform
 * files in /public. An absolute same-origin URL keeps the dynamic import as-is,
 * so the browser loads the public loader file as a static script.
 */
function freshFileset(base: Fileset): Fileset {
  wasmLoaderVersion += 1;
  const loaderPath = base.wasmLoaderPath;
  if (!loaderPath) return base;
  const absolute = new URL(loaderPath, self.location.href).href.split("#")[0];
  return {
    ...base,
    wasmLoaderPath: `${absolute}#instance=${wasmLoaderVersion}`,
  };
}

async function createHandLandmarker(
  fileset: Fileset,
  delegate: Delegate,
): Promise<HandLandmarker> {
  const canvas = offscreenCanvas();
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

async function createFaceLandmarker(
  fileset: Fileset,
  delegate: Delegate,
): Promise<FaceLandmarker> {
  const canvas = offscreenCanvas();
  return FaceLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: `${baseUrl}models/face_landmarker.task`,
      delegate,
    },
    ...(canvas ? { canvas } : {}),
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

async function createPoseLandmarker(
  fileset: Fileset,
  delegate: Delegate,
): Promise<PoseLandmarker> {
  const canvas = offscreenCanvas();
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: `${baseUrl}models/pose_landmarker_lite.task`,
      delegate,
    },
    ...(canvas ? { canvas } : {}),
    runningMode: "VIDEO",
    numPoses: 1,
    outputSegmentationMasks: false,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

/** Creates an optional landmarker with GPU → CPU fallback (fresh loader per attempt). */
async function createOptionalLandmarker(
  modality: OptionalModality,
  baseFileset: Fileset,
  delegate: Delegate,
): Promise<{ landmarker: FaceLandmarker | PoseLandmarker; delegate: Delegate }> {
  const create = (targetDelegate: Delegate) =>
    modality === "face"
      ? createFaceLandmarker(freshFileset(baseFileset), targetDelegate)
      : createPoseLandmarker(freshFileset(baseFileset), targetDelegate);
  try {
    const landmarker = await create(delegate);
    return { landmarker, delegate };
  } catch (error) {
    if (delegate === "CPU") throw error;
    const landmarker = await create("CPU");
    return { landmarker, delegate: "CPU" };
  }
}

function closeLandmarker(landmarker: { close(): void } | null): void {
  if (!landmarker) return;
  try {
    landmarker.close();
  } catch {
    // ignore close errors on a partially initialized task
  }
}

async function init(url: string, preferred: Delegate): Promise<void> {
  baseUrl = url;
  preferredDelegate = preferred;
  const started = performance.now();
  const baseFileset = await getFileset();
  try {
    handLandmarker = await createHandLandmarker(freshFileset(baseFileset), preferred);
    activeDelegate = preferred;
  } catch (gpuError) {
    if (preferred === "CPU") throw gpuError;
    // GPU delegate unavailable in this worker/browser: fall back to CPU safely.
    closeLandmarker(handLandmarker);
    handLandmarker = await createHandLandmarker(freshFileset(baseFileset), "CPU");
    activeDelegate = "CPU";
  }
  post({ type: "READY", delegate: activeDelegate, loadMs: performance.now() - started });
}

/* ---------- Optional model lifecycle ---------- */

async function ensureOptional(modality: OptionalModality): Promise<void> {
  const state = optional[modality];
  if (state.status === "loading" || state.status === "ready") return;
  const token = (state.loadToken += 1);
  state.status = "loading";
  state.error = null;
  postStatus(modality, "loading");
  const started = performance.now();
  try {
    const baseFileset = await getFileset();
    const { landmarker, delegate } = await createOptionalLandmarker(
      modality,
      baseFileset,
      preferredDelegate,
    );
    if (token !== state.loadToken || !state.enabled) {
      // Disabled or superseded while loading: close it again.
      closeLandmarker(landmarker);
      return;
    }
    state.landmarker = landmarker;
    state.delegate = delegate;
    state.status = "ready";
    state.unloader?.dispose();
    state.unloader = new IdleUnloader(() => {
      unloadOptional(modality);
    }, MODALITY_IDLE_UNLOAD_MS);
    state.unloader.touch();
    postStatus(modality, "ready", { delegate, loadMs: performance.now() - started });
  } catch (error) {
    if (token !== state.loadToken) return;
    const message = error instanceof Error ? error.message : "Model failed to load";
    state.status = "error";
    state.error = message;
    state.landmarker = null;
    postStatus(modality, "error", { message });
  }
}

/** Closes the landmarker immediately (modality disabled). */
function disableOptional(modality: OptionalModality): void {
  const state = optional[modality];
  state.enabled = false;
  state.loadToken += 1;
  state.unloader?.dispose();
  state.unloader = null;
  const hadModel = state.landmarker !== null || state.status !== "off";
  closeLandmarker(state.landmarker);
  state.landmarker = null;
  state.status = "off";
  state.error = null;
  if (hadModel) postStatus(modality, "unloaded");
}

/** Closes the landmarker after an idle grace period. */
function unloadOptional(modality: OptionalModality): void {
  const state = optional[modality];
  state.unloader?.dispose();
  state.unloader = null;
  if (!state.landmarker) return;
  closeLandmarker(state.landmarker);
  state.landmarker = null;
  state.status = "off";
  postStatus(modality, "unloaded");
}

function markOptionalError(modality: OptionalModality, error: unknown): void {
  const state = optional[modality];
  const message = error instanceof Error ? error.message : "Inference failed";
  state.loadToken += 1;
  state.unloader?.dispose();
  state.unloader = null;
  closeLandmarker(state.landmarker);
  state.landmarker = null;
  state.status = "error";
  state.error = message;
  postStatus(modality, "error", { message });
}

function setModalities(modalities: ModalitiesConfig): void {
  for (const modality of OPTIONAL_MODALITIES) {
    const state = optional[modality];
    const enable = Boolean(modalities[modality]);
    if (enable) {
      if (!state.enabled) {
        state.enabled = true;
        void ensureOptional(modality);
      } else if (state.status === "ready") {
        state.unloader?.touch();
      } else if (state.status === "off" || state.status === "error") {
        // Reload after an idle unload, or retry after an error.
        void ensureOptional(modality);
      }
    } else if (state.enabled || state.landmarker || state.status !== "off") {
      disableOptional(modality);
    }
  }
}

/* ---------- Detection ---------- */

function toHandFrame(
  result: ReturnType<HandLandmarker["detectForVideo"]>,
  index: number,
): HandFrame | null {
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

function detectFace(
  landmarker: FaceLandmarker,
  frame: ImageBitmap,
  timestamp: number,
): FaceFrame | null {
  const result = landmarker.detectForVideo(frame, timestamp);
  const landmarks = result.faceLandmarks?.[0];
  if (!landmarks || landmarks.length === 0) return null;
  const categories = result.faceBlendshapes?.[0]?.categories ?? [];
  const pick = (name: string): number =>
    categories.find((category) => category.categoryName === name)?.score ?? 0;
  const blendshapes: FaceBlendshapes = {
    eyeBlinkLeft: pick("eyeBlinkLeft"),
    eyeBlinkRight: pick("eyeBlinkRight"),
    jawOpen: pick("jawOpen"),
  };
  const matrix = result.facialTransformationMatrixes?.[0]?.data;
  return {
    landmarks: landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
    blendshapes,
    ...(matrix && matrix.length >= 16 ? { transformationMatrix: [...matrix] } : {}),
    score: 1,
  };
}

function detectPose(
  landmarker: PoseLandmarker,
  frame: ImageBitmap,
  timestamp: number,
): PoseFrame | null {
  const result = landmarker.detectForVideo(frame, timestamp);
  const landmarks = result.landmarks?.[0];
  if (!landmarks || landmarks.length === 0) return null;
  const world = result.worldLandmarks?.[0] ?? [];
  const poseLandmarks: PoseLandmark[] = landmarks.map((p) => ({
    x: p.x,
    y: p.y,
    z: p.z ?? 0,
    visibility: p.visibility ?? 0,
  }));
  let visibilitySum = 0;
  for (const point of poseLandmarks) visibilitySum += point.visibility;
  return {
    landmarks: poseLandmarks,
    world: world.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
    score: poseLandmarks.length > 0 ? visibilitySum / poseLandmarks.length : 0,
  };
}

async function detect(frame: ImageBitmap, timestamp: number): Promise<void> {
  const started = performance.now();
  try {
    let hands: HandFrame[] = [];
    let face: FaceFrame | null = null;
    let pose: PoseFrame | null = null;

    if (handLandmarker) {
      const result = handLandmarker.detectForVideo(frame, timestamp);
      const count = result.landmarks?.length ?? 0;
      for (let i = 0; i < count; i += 1) {
        const hand = toHandFrame(result, i);
        if (hand) hands.push(hand);
      }
    } else {
      hands = [];
    }

    frameIndex += 1;

    const faceState = optional.face;
    if (faceState.enabled && faceState.status === "ready" && faceState.landmarker) {
      faceState.unloader?.touch();
      try {
        face = detectFace(faceState.landmarker as FaceLandmarker, frame, timestamp);
      } catch (error) {
        markOptionalError("face", error);
      }
    }

    const poseState = optional.pose;
    // Pose moves slower than hands and face: run on the configured cadence.
    if (
      poseState.enabled &&
      poseState.status === "ready" &&
      poseState.landmarker &&
      frameIndex % Math.max(1, poseEveryN) === 0
    ) {
      poseState.unloader?.touch();
      try {
        pose = detectPose(poseState.landmarker as PoseLandmarker, frame, timestamp);
      } catch (error) {
        markOptionalError("pose", error);
      }
    }

    post({
      type: "RESULT",
      hands,
      face,
      pose,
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
  if (message.type === "SET_MODALITIES") {
    setModalities(message.modalities);
    return;
  }
  if (message.type === "SET_QUALITY") {
    poseEveryN = Math.max(1, Math.round(message.poseEveryN));
    return;
  }
  if (message.type === "DETECT") {
    void detect(message.frame, message.timestamp);
  }
};
