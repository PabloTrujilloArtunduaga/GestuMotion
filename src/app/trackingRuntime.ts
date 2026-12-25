import { CameraManager, CameraError } from "../camera/cameraManager";
import type { FixtureFrame, GestureFixture } from "../gesture/fixtures";
import { MultimodalEngine } from "../gesture/multimodal";
import type { ModalityInput, MultimodalResult } from "../gesture/multimodal";
import type { GestureTransitionType } from "../gesture/stateMachine";
import { clearTrackingBuffer, createTrackingBuffer } from "../gesture/trackingBuffer";
import type { TrackingBuffer } from "../gesture/trackingBuffer";
import { GESTURE_LABELS } from "../gesture/types";
import type {
  FaceTrack,
  GestureId,
  HandTrack,
  HeadCalibrationState,
  PoseTrack,
  TwoHandTrack,
  Vec3,
} from "../gesture/types";
import { ActionMapper } from "../interaction/actionMapper";
import { createEventId, InteractionEventBus } from "../interaction/eventBus";
import type {
  GestureLifecycleState,
  InteractionEvent,
  InteractionEventType,
  Modality,
} from "../interaction/events";
import { UNCALIBRATED, useUiStore } from "../state/store";
import type { ActiveGestureHud, EventLogKind, HandHud, SparkPoint } from "../state/store";
import { toActionMapping } from "../storage/configBundle";
import { localStore } from "../storage/localStore";
import {
  AdaptiveQualityController,
  initialQualityForTier,
  QUALITY_PROFILES,
} from "../vision/adaptiveQuality";
import type { QualityLevel, QualityProfile } from "../vision/adaptiveQuality";
import { probeCapabilities } from "../vision/capabilityProbe";
import type { CapabilityReport } from "../vision/capabilityProbe";
import type { ModalityStatusEvent, OptionalModality, VisionResult } from "../vision/types";
import { VisionWorkerClient } from "../vision/workerClient";

const TRANSITION_EVENT: Record<
  GestureTransitionType,
  { type: InteractionEventType; state: GestureLifecycleState }
> = {
  started: { type: "GESTURE_STARTED", state: "active" },
  completed: { type: "GESTURE_COMPLETED", state: "completed" },
  cancelled: { type: "GESTURE_CANCELLED", state: "cancelled" },
};

const PALM_POINT_INDICES = [0, 5, 9, 13, 17];
const FINGERTIP_INDICES = new Set([4, 8, 12, 16, 20]);

/** Hand skeleton connections (MediaPipe 21-point topology). */
const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const COLORS = {
  canvas: "#111214",
  hairline: "#2c3038",
  guide: "#434956",
  ink: "#edeff2",
  signal: "#e85d3f",
  lock: "#2fa89b",
  warn: "#d99b26",
} as const;

function palmCenter(landmarks: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  let count = 0;
  for (const index of PALM_POINT_INDICES) {
    const point = landmarks[index];
    if (!point) continue;
    x += point.x;
    y += point.y;
    z += point.z;
    count += 1;
  }
  return count ? { x: x / count, y: y / count, z: count ? z / count : 0 } : { x: 0.5, y: 0.5, z: 0 };
}

function gestureLabel(gestureId: string | undefined): string {
  if (!gestureId) return "—";
  return GESTURE_LABELS[gestureId as GestureId] ?? gestureId;
}

function sourceLabel(source: Modality): string {
  switch (source) {
    case "hand":
      return "Hand";
    case "face":
      return "Face";
    case "pose":
      return "Body";
    case "system":
      return "Combo";
  }
}

function describeEvent(event: InteractionEvent): { kind: EventLogKind; summary: string } {
  if (event.type.startsWith("GESTURE_")) {
    const entity =
      event.handedness === "Both"
        ? "Both hands"
        : (event.handedness ?? sourceLabel(event.source));
    return {
      kind: "gesture",
      summary: `${gestureLabel(event.gestureId)} · ${entity} · ${event.confidence.toFixed(2)}`,
    };
  }
  if (event.type === "ACTION_TRIGGERED") {
    return {
      kind: "gesture",
      summary: `${gestureLabel(event.gestureId)} → ${event.actionId ?? "—"}`,
    };
  }
  if (event.type === "HAND_DETECTED") {
    return { kind: "tracking", summary: `${event.handedness ?? "Hand"} hand detected` };
  }
  if (event.type === "HAND_LOST") {
    return { kind: "tracking", summary: `${event.handedness ?? "Hand"} hand lost` };
  }
  if (event.type === "FACE_DETECTED") {
    return { kind: "tracking", summary: "Face detected" };
  }
  if (event.type === "FACE_LOST") {
    return { kind: "tracking", summary: "Face lost" };
  }
  if (event.type === "POSE_DETECTED") {
    return { kind: "tracking", summary: "Body detected" };
  }
  if (event.type === "POSE_LOST") {
    return { kind: "tracking", summary: "Body lost" };
  }
  return { kind: "system", summary: event.gestureId ?? event.type };
}

interface PlaybackState {
  name: string;
  fixture: GestureFixture;
  toInput: (frame: FixtureFrame) => ModalityInput;
  baseTime: number;
  nextIndex: number;
  resolve: () => void;
}

/**
 * Main-thread orchestrator: camera → vision worker → gesture engine → event bus → HUD.
 * High-frequency data stays in `buffer`; React receives throttled snapshots only.
 */
export class TrackingRuntime {
  readonly eventBus = new InteractionEventBus();
  readonly buffer: TrackingBuffer = createTrackingBuffer();
  readonly capabilities: CapabilityReport = probeCapabilities();
  private qualityLevel: QualityLevel = initialQualityForTier(this.capabilities.tier);
  private readonly adaptiveQuality = new AdaptiveQualityController(this.qualityLevel, {
    thresholdMs: 65,
    windowSize: 30,
    slowWindowsRequired: 2,
  });

  private readonly camera: CameraManager;
  private readonly engine = new MultimodalEngine();
  private readonly actionMapper = new ActionMapper();
  private readonly video: HTMLVideoElement;
  private workerClient: VisionWorkerClient | null = null;
  private workerReady = false;
  private stageCanvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private mounted = false;
  private generation = 0;
  private lastVideoTime = -1;
  private lastDetectTs = 0;
  private lastDetectRequestAt = 0;
  private resultTimes: number[] = [];
  private renderTimes: number[] = [];
  private lastLatencyMs = 0;
  private lastInferMs = 0;
  private lastHudPush = 0;
  private lastTelemetryPush = 0;
  private unsubscribeStore: (() => void) | null = null;
  private currentStageGeometry: { dx: number; dy: number; dw: number; dh: number; mirror: boolean } | null = null;
  private lastTwoHand: TwoHandTrack | null = null;
  private history: SparkPoint[] = [];
  private playback: PlaybackState | null = null;
  private fixtureLoadToken = 0;
  private lastFaceTrack: FaceTrack | null = null;
  private lastPoseTrack: PoseTrack | null = null;
  private lastCalibration: HeadCalibrationState = UNCALIBRATED;
  private faceDetected = false;
  private poseDetected = false;

  constructor() {
    const profile = QUALITY_PROFILES[this.qualityLevel];
    this.camera = new CameraManager({
      width: profile.captureWidth,
      height: profile.captureHeight,
    });
    this.video = document.createElement("video");
    this.video.className = "gm-video-source";
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    this.video.setAttribute("aria-hidden", "true");
    this.camera.attachVideo(this.video);
    this.camera.onEnded = () => this.handleTrackEnded();
  }

  /* ---------- Lifecycle ---------- */

  mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    document.body.appendChild(this.video);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    useUiStore.getState().setQuality(this.qualityLevel, null);

    this.engine.setMirrored(useUiStore.getState().mirror);
    this.unsubscribeStore = useUiStore.subscribe((state, prev) => {
      if (
        state.smoothingMinCutoff !== prev.smoothingMinCutoff ||
        state.smoothingBeta !== prev.smoothingBeta
      ) {
        this.engine.setSmoothing({
          minCutoff: state.smoothingMinCutoff,
          beta: state.smoothingBeta,
          dCutoff: 1.0,
        });
      }
      if (state.mirror !== prev.mirror && !this.playback) {
        this.engine.setMirrored(state.mirror);
      }
    });

    this.rafId = requestAnimationFrame(this.loop);
  }

  dispose(): void {
    this.mounted = false;
    this.generation += 1;
    this.stopFixture();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;
    this.cancelTracking(performance.now(), true);
    this.camera.onEnded = null;
    this.camera.stop();
    this.workerClient?.dispose();
    this.workerClient = null;
    this.workerReady = false;
    this.eventBus.clear();
    this.video.remove();
    this.stageCanvas = null;
  }

  setStageCanvas(canvas: HTMLCanvasElement | null): void {
    this.stageCanvas = canvas;
  }

  /** Reloads saved gesture-to-action mappings from local storage. */
  async refreshActionMappings(): Promise<void> {
    const stored = await localStore.listMappings();
    this.actionMapper.setMappings(stored.map(toActionMapping));
    const message = localStore.getMode() === "memory" ? localStore.getModeMessage() : null;
    if (message) useUiStore.getState().setPersistenceNotice(message);
  }

  /* ---------- Camera & worker ---------- */

  async enableCamera(deviceId?: string): Promise<void> {
    this.stopFixture();
    const store = useUiStore.getState();
    const selected = deviceId || store.selectedDeviceId || undefined;
    const generation = ++this.generation;

    store.setCameraState("requesting", null);
    try {
      await this.camera.start(selected);
    } catch (error) {
      if (generation !== this.generation) return;
      const message =
        error instanceof CameraError ? error.message : "The camera could not be started. Try again.";
      useUiStore.getState().setCameraState("error", message);
      return;
    }
    if (generation !== this.generation) {
      this.camera.stop();
      return;
    }

    useUiStore.getState().setCameraState("initializing", null);
    try {
      await this.ensureWorker();
    } catch (error) {
      if (generation !== this.generation) return;
      this.camera.stop();
      const message =
        error instanceof Error ? error.message : "The hand tracking model could not be loaded.";
      useUiStore.getState().setCameraState("error", message);
      return;
    }
    if (generation !== this.generation) {
      this.camera.stop();
      return;
    }
    this.syncWorkerModalities();
    this.syncWorkerQuality();
    this.lastDetectRequestAt = 0;

    const devices = await this.camera.listDevices();
    if (generation !== this.generation) return;
    const ui = useUiStore.getState();
    ui.setDevices(
      devices.map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Camera ${index + 1}`,
      })),
    );
    ui.setNoCameraMode(false);
    ui.setCameraState("live", null);
    this.lastVideoTime = -1;
  }

  disableCamera(): void {
    this.generation += 1;
    this.stopFixture();
    this.camera.stop();
    this.cancelTracking(performance.now(), true);
    useUiStore.getState().setCameraState("idle", null);
  }

  /* ---------- Optional modalities (lazy Face / Pose models) ---------- */

  /** Enables or disables Face/Pose tracking. The worker loads the model on demand. */
  setModality(modality: OptionalModality, enabled: boolean): void {
    const store = useUiStore.getState();
    store.setModalityEnabled(modality, enabled);
    if (!enabled) {
      this.cancelModalityTracking(modality, performance.now());
      useUiStore.getState().setModalityStatus(modality, "off", null);
    } else {
      const live = this.camera.active && this.workerReady;
      useUiStore.getState().setModalityStatus(modality, live ? "loading" : "pending", null);
    }
    if (this.workerClient) {
      const next = useUiStore.getState().modalities;
      this.workerClient.setModalities({ face: next.face, pose: next.pose });
    }
  }

  /** Starts the 1.5 s neutral head calibration (requires the Face modality). */
  startHeadCalibration(): void {
    if (!useUiStore.getState().modalities.face) return;
    const now = performance.now();
    this.engine.startHeadCalibration(now);
    this.lastCalibration = this.engine.getHeadCalibration(now);
    useUiStore.getState().setCalibration(this.lastCalibration);
  }

  private syncWorkerModalities(): void {
    if (!this.workerClient) return;
    const { face, pose } = useUiStore.getState().modalities;
    this.workerClient.setModalities({ face, pose });
  }

  private syncWorkerQuality(): void {
    this.workerClient?.setQuality(QUALITY_PROFILES[this.qualityLevel].poseEveryN);
  }

  /** Applies an adaptive quality step: store notice, Pose cadence, and capture size. */
  private applyQualityLevel(level: QualityLevel, medianMs: number): void {
    const previousProfile = QUALITY_PROFILES[this.qualityLevel];
    this.qualityLevel = level;
    const profile = QUALITY_PROFILES[level];
    const notice = `Quality stepped down to ${profile.label}: median inference ${Math.round(
      medianMs,
    )} ms. Capture ${profile.captureWidth}×${profile.captureHeight}, up to ${
      profile.maxInferenceHz
    } inference per second.`;
    useUiStore.getState().setQuality(level, notice);
    this.workerClient?.setQuality(profile.poseEveryN);
    if (
      previousProfile.captureWidth !== profile.captureWidth ||
      previousProfile.captureHeight !== profile.captureHeight
    ) {
      void this.restartCameraForQuality(profile);
    }
  }

  private async restartCameraForQuality(profile: QualityProfile): Promise<void> {
    this.camera.setResolution({ width: profile.captureWidth, height: profile.captureHeight });
    if (!this.camera.active || this.playback || document.hidden) return;
    const deviceId = useUiStore.getState().selectedDeviceId || undefined;
    const generation = ++this.generation;
    this.lastVideoTime = -1;
    this.lastDetectRequestAt = 0;
    try {
      await this.camera.start(deviceId);
      if (generation !== this.generation) this.camera.stop();
    } catch {
      if (generation === this.generation) {
        useUiStore
          .getState()
          .setQuality(this.qualityLevel, "The camera could not restart at the lower capture resolution.");
      }
    }
  }

  private handleModalityStatus(event: ModalityStatusEvent): void {
    const store = useUiStore.getState();
    if (event.status === "error") {
      store.setModalityStatus(event.modality, "error", event.message ?? "Model failed to load");
      return;
    }
    if (event.status === "unloaded") {
      store.setModalityStatus(event.modality, "unloaded", null);
      return;
    }
    store.setModalityStatus(event.modality, event.status, null);
  }

  /** Cancels gestures from one modality when the user turns it off. */
  private cancelModalityTracking(modality: OptionalModality, timestamp: number): void {
    const { transitions, wasDetected } =
      modality === "face" ? this.engine.cancelFace(timestamp) : this.engine.cancelPose(timestamp);
    for (const { source, transition } of transitions) {
      this.emit({
        type: "GESTURE_CANCELLED",
        timestamp,
        source: source === "combo" ? "system" : source,
        gestureId: transition.gestureId,
        confidence: transition.confidence,
        state: "cancelled",
      });
    }
    if (modality === "face") {
      const tracked = wasDetected || this.faceDetected;
      this.faceDetected = false;
      this.lastFaceTrack = null;
      this.buffer.face = null;
      if (tracked) {
        this.emit({
          type: "FACE_LOST",
          timestamp,
          source: "face",
          confidence: 0,
          state: "idle",
        });
      }
    } else {
      const tracked = wasDetected || this.poseDetected;
      this.poseDetected = false;
      this.lastPoseTrack = null;
      this.buffer.pose = null;
      if (tracked) {
        this.emit({
          type: "POSE_LOST",
          timestamp,
          source: "pose",
          confidence: 0,
          state: "idle",
        });
      }
    }
  }

  /* ---------- Synthetic fixture playback (Developer Playground) ---------- */

  /**
   * Plays a synthetic landmark fixture through the same engine + event pipeline
   * without a webcam. Stops any live camera first. Resolves when finished or stopped.
   * Fixture JSON is loaded on demand so it never weighs down the main bundle.
   */
  async playFixture(name: string): Promise<void> {
    const token = ++this.fixtureLoadToken;
    const fixtures = await import("../gesture/fixtures");
    if (token !== this.fixtureLoadToken) return;
    const fixture = fixtures.getFixture(name);
    if (!fixture) return;
    if (this.camera.active) this.disableCamera();
    this.stopFixture();
    this.cancelTracking(performance.now(), true);
    const baseTime = performance.now();
    this.engine.setMirrored(fixture.mirrored);
    const toInput = (frame: FixtureFrame): ModalityInput => ({
      hands: fixtures.fixtureFrameToHandFrames(frame),
      face: frame.face ? fixtures.fixtureFaceToFrame(frame.face) : null,
      pose: frame.pose ? fixtures.fixturePoseToFrame(frame.pose) : null,
    });
    if (fixture.calibrationMs) {
      this.engine.startHeadCalibration(baseTime);
      this.lastCalibration = this.engine.getHeadCalibration(baseTime);
    }
    return new Promise<void>((resolve) => {
      this.playback = {
        name,
        fixture,
        toInput,
        baseTime,
        nextIndex: 0,
        resolve,
      };
    });
  }

  stopFixture(): void {
    this.fixtureLoadToken += 1;
    const current = this.playback;
    if (!current) return;
    this.playback = null;
    this.engine.setMirrored(useUiStore.getState().mirror);
    this.cancelTracking(performance.now(), true);
    current.resolve();
  }

  private advancePlayback(now: number): void {
    const playback = this.playback;
    if (!playback) return;
    const elapsed = now - playback.baseTime;
    const frames = playback.fixture.frames;
    while (playback.nextIndex < frames.length && frames[playback.nextIndex].t <= elapsed) {
      const frame = frames[playback.nextIndex];
      this.processFixtureFrame(playback.toInput, frame, playback.baseTime + frame.t);
      playback.nextIndex += 1;
    }
    if (playback.nextIndex >= frames.length) {
      this.playback = null;
      this.engine.setMirrored(useUiStore.getState().mirror);
      playback.resolve();
    }
  }

  private processFixtureFrame(
    toInput: (frame: FixtureFrame) => ModalityInput,
    frame: FixtureFrame,
    timestamp: number,
  ): void {
    this.applyEngineResult(this.engine.process(toInput(frame), timestamp));
  }

  private async ensureWorker(): Promise<void> {
    if (this.workerReady && this.workerClient) return;
    if (!this.workerClient) {
      const client = new VisionWorkerClient();
      client.events = {
        onResult: (result) => this.handleResult(result),
        onError: (message, fatal) => this.handleWorkerError(message, fatal),
        onModalityStatus: (status) => this.handleModalityStatus(status),
      };
      this.workerClient = client;
    }
    try {
      const info = await this.workerClient.init("GPU");
      useUiStore.getState().setModelInfo(info.delegate, info.loadMs);
      this.workerReady = true;
      this.syncWorkerModalities();
      this.syncWorkerQuality();
    } catch (error) {
      this.workerClient?.dispose();
      this.workerClient = null;
      this.workerReady = false;
      throw error;
    }
  }

  private handleTrackEnded(): void {
    this.generation += 1;
    this.cancelTracking(performance.now(), true);
    useUiStore
      .getState()
      .setCameraState("error", "The camera was disconnected. Reconnect it or continue without a camera.");
  }

  private handleWorkerError(message: string, fatal: boolean): void {
    if (!fatal) return;
    this.workerReady = false;
    this.workerClient?.dispose();
    this.workerClient = null;
    this.generation += 1;
    this.camera.stop();
    this.cancelTracking(performance.now(), true);
    const store = useUiStore.getState();
    store.setCameraState("error", `Hand tracking stopped: ${message}`);
    for (const modality of ["face", "pose"] as const) {
      if (store.modalities[modality]) store.setModalityStatus(modality, "pending", null);
    }
  }

  /* ---------- Frame handling ---------- */

  private handleResult(result: VisionResult): void {
    if (!this.camera.active || this.playback) return;
    const now = performance.now();
    this.lastLatencyMs = Math.max(0, now - result.timestamp);
    this.lastInferMs = result.inferMs;
    const qualityUpdate = this.adaptiveQuality.push(result.inferMs);
    if (qualityUpdate.changed) this.applyQualityLevel(qualityUpdate.level, qualityUpdate.medianMs);
    this.resultTimes.push(now);
    this.trimWindow(this.resultTimes, now, 1000);

    this.applyEngineResult(
      this.engine.process(
        { hands: result.hands, face: result.face, pose: result.pose },
        result.timestamp,
      ),
    );
  }

  /** Shared by live camera results and synthetic fixture playback. */
  private applyEngineResult(engineResult: MultimodalResult): void {
    const handResult = engineResult.hand;
    this.buffer.timestamp = engineResult.timestamp;
    this.buffer.hands = handResult.hands;
    this.buffer.face = engineResult.face.track.detected ? engineResult.face.track : null;
    this.buffer.pose = engineResult.pose.track.detected ? engineResult.pose.track : null;
    this.lastTwoHand = handResult.twoHand;
    this.lastFaceTrack = engineResult.face.track;
    this.lastPoseTrack = engineResult.pose.track;
    this.lastCalibration = engineResult.face.calibration;
    this.buffer.revision += 1;

    const faceCenter = engineResult.face.track.center;
    const poseCenter = engineResult.pose.track.center;

    for (const { source, handedness, transition } of engineResult.transitions) {
      const mapping = TRANSITION_EVENT[transition.type];
      const eventSource: Modality = source === "combo" ? "system" : source;
      const handHandedness = source === "hand" ? handedness : undefined;
      let coordinates: InteractionEvent["coordinates"];
      if (source === "hand") {
        const hand =
          handedness === "Both"
            ? null
            : handResult.hands.find((h) => h.handedness === handedness);
        coordinates = hand
          ? this.toNormalizedPoint(palmCenter(hand.landmarks))
          : handedness === "Both"
            ? this.twoHandPoint(handResult.hands)
            : undefined;
      } else if (source === "face") {
        coordinates = faceCenter ? this.toNormalizedPoint(faceCenter) : undefined;
      } else if (source === "pose") {
        coordinates = poseCenter ? this.toNormalizedPoint(poseCenter) : undefined;
      } else {
        coordinates =
          this.twoHandPoint(handResult.hands) ??
          (faceCenter ? this.toNormalizedPoint(faceCenter) : undefined);
      }

      const event = this.emit({
        type: mapping.type,
        timestamp: transition.timestamp,
        source: eventSource,
        ...(handHandedness ? { handedness: handHandedness } : {}),
        gestureId: transition.gestureId,
        coordinates,
        confidence: transition.confidence,
        state: mapping.state,
      });

      // Resolve user-configured gesture → action mappings (empty by default).
      if (transition.type === "started") {
        const resolved = this.actionMapper.resolve(
          event.source,
          transition.gestureId,
          useUiStore.getState().view,
        );
        if (resolved) {
          this.emit({
            type: "ACTION_TRIGGERED",
            timestamp: transition.timestamp,
            source: event.source,
            ...(handHandedness ? { handedness: handHandedness } : {}),
            gestureId: transition.gestureId,
            actionId: resolved.actionId,
            coordinates,
            confidence: transition.confidence,
            state: "active",
          });
        }
      }
    }

    for (const handedness of handResult.handsDetected) {
      const hand = handResult.hands.find((h) => h.handedness === handedness);
      this.emit({
        type: "HAND_DETECTED",
        timestamp: engineResult.timestamp,
        source: "hand",
        handedness,
        confidence: hand?.score ?? 1,
        state: "idle",
      });
    }

    for (const handedness of handResult.handsLost) {
      this.emit({
        type: "HAND_LOST",
        timestamp: engineResult.timestamp,
        source: "hand",
        handedness,
        confidence: 0,
        state: "idle",
      });
    }

    // Face and body presence events fire once per appearance or loss.
    if (engineResult.face.detected && !this.faceDetected) {
      this.faceDetected = true;
      this.emit({
        type: "FACE_DETECTED",
        timestamp: engineResult.timestamp,
        source: "face",
        confidence: 1,
        state: "idle",
      });
    } else if (!engineResult.face.detected && this.faceDetected) {
      this.faceDetected = false;
      this.emit({
        type: "FACE_LOST",
        timestamp: engineResult.timestamp,
        source: "face",
        confidence: 0,
        state: "idle",
      });
    }

    if (engineResult.pose.detected && !this.poseDetected) {
      this.poseDetected = true;
      this.emit({
        type: "POSE_DETECTED",
        timestamp: engineResult.timestamp,
        source: "pose",
        confidence: 1,
        state: "idle",
      });
    } else if (!engineResult.pose.detected && this.poseDetected) {
      this.poseDetected = false;
      this.emit({
        type: "POSE_LOST",
        timestamp: engineResult.timestamp,
        source: "pose",
        confidence: 0,
        state: "idle",
      });
    }
  }

  private twoHandPoint(hands: readonly HandTrack[]): { x: number; y: number; z: number } | undefined {
    if (hands.length === 0) return undefined;
    let x = 0;
    let y = 0;
    let z = 0;
    for (const hand of hands) {
      const point = palmCenter(hand.landmarks);
      x += point.x;
      y += point.y;
      z += point.z;
    }
    return this.toNormalizedPoint({ x: x / hands.length, y: y / hands.length, z: z / hands.length });
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden && this.camera.active) {
      // Cancel transient gestures when the tab is hidden; never emit "completed".
      this.cancelTracking(performance.now(), false);
    }
  };

  private cancelTracking(timestamp: number, emitHandLost: boolean): void {
    const tracked = this.buffer.hands.map((h) => h.handedness);
    const trackedFace = this.faceDetected;
    const trackedPose = this.poseDetected;
    const { transitions } = this.engine.cancelAll(timestamp);
    for (const { source, handedness, transition } of transitions) {
      this.emit({
        type: "GESTURE_CANCELLED",
        timestamp,
        source: source === "combo" ? "system" : source,
        ...(source === "hand" && handedness ? { handedness } : {}),
        gestureId: transition.gestureId,
        confidence: transition.confidence,
        state: "cancelled",
      });
    }
    this.lastTwoHand = null;
    this.lastFaceTrack = null;
    this.lastPoseTrack = null;
    this.faceDetected = false;
    this.poseDetected = false;
    this.history = [];
    if (emitHandLost) {
      for (const handedness of tracked) {
        this.emit({
          type: "HAND_LOST",
          timestamp,
          source: "hand",
          handedness,
          confidence: 0,
          state: "idle",
        });
      }
      if (trackedFace) {
        this.emit({
          type: "FACE_LOST",
          timestamp,
          source: "face",
          confidence: 0,
          state: "idle",
        });
      }
      if (trackedPose) {
        this.emit({
          type: "POSE_LOST",
          timestamp,
          source: "pose",
          confidence: 0,
          state: "idle",
        });
      }
    }
    clearTrackingBuffer(this.buffer);
    this.resultTimes = [];
    useUiStore.getState().clearTrackingHud();
  }

  private toNormalizedPoint(p: Vec3): { x: number; y: number; z: number } {
    const mirror = useUiStore.getState().mirror;
    return { x: mirror ? 1 - p.x : p.x, y: p.y, z: p.z };
  }

  private emit(input: {
    type: InteractionEventType;
    timestamp: number;
    source: InteractionEvent["source"];
    handedness?: "Left" | "Right" | "Both";
    gestureId?: string;
    actionId?: string;
    coordinates?: InteractionEvent["coordinates"];
    confidence: number;
    state: GestureLifecycleState;
  }): InteractionEvent {
    const event: InteractionEvent = {
      id: createEventId(input.timestamp),
      type: input.type,
      timestamp: input.timestamp,
      source: input.source,
      ...(input.handedness ? { handedness: input.handedness } : {}),
      ...(input.gestureId ? { gestureId: input.gestureId } : {}),
      ...(input.actionId ? { actionId: input.actionId } : {}),
      ...(input.coordinates ? { coordinates: input.coordinates } : {}),
      confidence: input.confidence,
      state: input.state,
    };
    this.eventBus.emit(event);
    const { kind, summary } = describeEvent(event);
    useUiStore.getState().pushEventLog({
      id: event.id,
      timestamp: event.timestamp,
      type: event.type,
      kind,
      summary,
    });
    return event;
  }

  /* ---------- Main loop ---------- */

  private loop = (now: number): void => {
    if (!this.mounted) return;
    this.rafId = requestAnimationFrame(this.loop);

    // 0. Advance synthetic fixture playback when active (no camera needed).
    if (this.playback) this.advancePlayback(now);

    // 1. Schedule inference when a new video frame is available and the worker is idle.
    if (
      !this.playback &&
      this.camera.active &&
      this.workerReady &&
      this.workerClient &&
      this.video.readyState >= 2 &&
      !document.hidden
    ) {
      const videoTime = this.video.currentTime;
      const minInterval = 1000 / QUALITY_PROFILES[this.qualityLevel].maxInferenceHz;
      if (videoTime !== this.lastVideoTime && now - this.lastDetectRequestAt >= minInterval) {
        this.lastVideoTime = videoTime;
        this.lastDetectRequestAt = now;
        this.lastDetectTs = Math.max(now, this.lastDetectTs + 1);
        this.workerClient.processFrame(this.video, this.lastDetectTs);
      }
    }

    // 2. Render preview + skeleton overlay directly from the mutable buffer.
    if (this.stageCanvas) {
      this.drawStage(now);
      this.renderTimes.push(now);
      this.trimWindow(this.renderTimes, now, 1000);
    }

    // 3. Throttled snapshots: HUD ≤ 10 Hz, telemetry ≤ 4 Hz.
    if (now - this.lastHudPush >= 100) {
      this.lastHudPush = now;
      this.pushHud(now);
    }
    if (now - this.lastTelemetryPush >= 250) {
      this.lastTelemetryPush = now;
      this.pushTelemetry(now);
    }
  };

  private trimWindow(times: number[], now: number, windowMs: number): void {
    while (times.length > 0 && now - times[0] > windowMs) times.shift();
  }

  private pushHud(now: number): void {
    const hands = this.buffer.hands;
    const activeCandidates: ActiveGestureHud[] = [];
    const candidateCandidates: ActiveGestureHud[] = [];
    const pushCandidate = (entry: ActiveGestureHud) => {
      if (entry.state === "active") activeCandidates.push(entry);
      else candidateCandidates.push(entry);
    };

    for (const hand of hands) {
      if (!hand.gestureId) continue;
      if (hand.state === "active" || hand.state === "candidate") {
        pushCandidate({
          gestureId: hand.gestureId,
          score: hand.gestureScore,
          state: hand.state,
          handedness: hand.handedness,
        });
      }
    }

    const twoHand = this.lastTwoHand;
    if (twoHand?.gestureId && (twoHand.state === "active" || twoHand.state === "candidate")) {
      pushCandidate({
        gestureId: twoHand.gestureId,
        score: twoHand.gestureScore,
        state: twoHand.state,
        handedness: "Both",
      });
    }

    const faceTrack = this.lastFaceTrack;
    if (
      faceTrack?.detected &&
      faceTrack.gestureId &&
      (faceTrack.state === "active" || faceTrack.state === "candidate")
    ) {
      pushCandidate({
        gestureId: faceTrack.gestureId,
        score: faceTrack.gestureScore,
        state: faceTrack.state,
        handedness: "Face",
      });
    }

    const poseTrack = this.lastPoseTrack;
    if (
      poseTrack?.detected &&
      poseTrack.gestureId &&
      (poseTrack.state === "active" || poseTrack.state === "candidate")
    ) {
      pushCandidate({
        gestureId: poseTrack.gestureId,
        score: poseTrack.gestureScore,
        state: poseTrack.state,
        handedness: "Body",
      });
    }

    const bestOf = (list: ActiveGestureHud[]): ActiveGestureHud | null => {
      if (list.length === 0) return null;
      return [...list].sort((a, b) => b.score - a.score)[0];
    };
    const active = bestOf(activeCandidates) ?? bestOf(candidateCandidates);

    const handHud: HandHud[] = hands.map((hand) => ({
      handedness: hand.handedness,
      state: hand.state,
      gestureId: hand.gestureId,
      score: hand.gestureScore,
      scores: hand.scores,
    }));
    if (twoHand && (hands.length >= 2 || twoHand.state !== "idle" || twoHand.gestureId)) {
      handHud.push({
        handedness: "Both",
        state: twoHand.state,
        gestureId: twoHand.gestureId,
        score: twoHand.gestureScore,
        scores: twoHand.scores,
      });
    }
    if (faceTrack?.detected) {
      handHud.push({
        handedness: "Face",
        state: faceTrack.state,
        gestureId: faceTrack.gestureId,
        score: faceTrack.gestureScore,
        scores: faceTrack.scores,
      });
    }
    if (poseTrack?.detected) {
      handHud.push({
        handedness: "Body",
        state: poseTrack.state,
        gestureId: poseTrack.gestureId,
        score: poseTrack.gestureScore,
        scores: poseTrack.scores,
      });
    }

    this.history.push({
      t: Math.round(now),
      score: active?.score ?? 0,
      state: active?.state ?? "idle",
      gestureId: active?.gestureId ?? null,
      handedness: active?.handedness ?? "Both",
    });
    if (this.history.length > 80) this.history.shift();

    useUiStore.getState().setHud({
      handsTracked: hands.length,
      facesTracked: faceTrack?.detected ? 1 : 0,
      poseTracked: Boolean(poseTrack?.detected),
      activeGesture: active,
      handHud,
      faceHud:
        faceTrack && faceTrack.detected
          ? {
              detected: true,
              calibrated: faceTrack.calibrated,
              angles: faceTrack.angles,
              blink: faceTrack.blink,
              mouthOpen: faceTrack.mouthOpen,
              state: faceTrack.state,
              gestureId: faceTrack.gestureId,
              score: faceTrack.gestureScore,
              scores: faceTrack.scores,
            }
          : null,
      poseHud:
        poseTrack && poseTrack.detected
          ? {
              detected: true,
              state: poseTrack.state,
              gestureId: poseTrack.gestureId,
              score: poseTrack.gestureScore,
              scores: poseTrack.scores,
              armRaise: poseTrack.armRaise,
              lean: poseTrack.lean,
            }
          : null,
      gestureHistory: [...this.history],
      calibration: this.lastCalibration,
    });
  }

  private pushTelemetry(now: number): void {
    this.trimWindow(this.resultTimes, now, 1000);
    this.trimWindow(this.renderTimes, now, 1000);
    useUiStore.getState().setTelemetry({
      inferFps: this.resultTimes.length,
      renderFps: this.renderTimes.length,
      latencyMs: Math.round(this.lastLatencyMs),
      inferMs: Math.round(this.lastInferMs),
      droppedFrames: this.workerClient?.droppedFrames ?? 0,
    });
  }

  /* ---------- Canvas rendering (preview + skeleton overlay) ---------- */

  private drawStage(now: number): void {
    const canvas = this.stageCanvas;
    if (!canvas) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = COLORS.canvas;
    ctx.fillRect(0, 0, width, height);

    const store = useUiStore.getState();
    const live = store.cameraStatus === "live";
    this.currentStageGeometry = null;

    if (live && store.previewVisible && this.video.readyState >= 2 && this.video.videoWidth > 0) {
      const vw = this.video.videoWidth;
      const vh = this.video.videoHeight;
      const scale = Math.max(width / vw, height / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      const dx = (width - dw) / 2;
      const dy = (height - dh) / 2;
      this.currentStageGeometry = { dx, dy, dw, dh, mirror: store.mirror };

      ctx.save();
      if (store.mirror) {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(this.video, dx, dy, dw, dh);
      ctx.restore();
    }

    if (!live) return;

    if (!this.currentStageGeometry) {
      this.currentStageGeometry = { dx: 0, dy: 0, dw: width, dh: height, mirror: store.mirror };
    }

    this.drawFramingGuide(ctx, width, height);

    if (store.skeletonVisible && this.buffer.hands.length > 0) {
      this.drawHands(ctx);
    }

    // Subtle live timestamp tick to keep render loop honest (non-interactive).
    void now;
  }

  private drawFramingGuide(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.save();
    ctx.strokeStyle = COLORS.hairline;
    ctx.lineWidth = 1;
    const inset = 20;
    const arm = 18;
    const corners: Array<[number, number, number, number]> = [
      [inset, inset, 1, 1],
      [width - inset, inset, -1, 1],
      [inset, height - inset, 1, -1],
      [width - inset, height - inset, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * arm);
      ctx.stroke();
    }
    // Center reticle
    ctx.strokeStyle = COLORS.guide;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 8, height / 2);
    ctx.lineTo(width / 2 + 8, height / 2);
    ctx.moveTo(width / 2, height / 2 - 8);
    ctx.lineTo(width / 2, height / 2 + 8);
    ctx.stroke();
    ctx.restore();
  }

  private drawHands(ctx: CanvasRenderingContext2D): void {
    const geometry = this.currentStageGeometry;
    if (!geometry) return;
    const { dx, dy, dw, dh, mirror } = geometry;
    const toPx = (p: Vec3): [number, number] => {
      const x = dx + p.x * dw;
      return [mirror ? dx + dw - (x - dx) : x, dy + p.y * dh];
    };

    const hands = this.buffer.hands;

    // Connections
    ctx.save();
    ctx.strokeStyle = "rgba(47, 168, 155, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const hand of hands) {
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = hand.landmarks[a];
        const pb = hand.landmarks[b];
        if (!pa || !pb) continue;
        const [ax, ay] = toPx(pa);
        const [bx, by] = toPx(pb);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Landmark points
    for (const hand of hands) {
      for (let i = 0; i < hand.landmarks.length; i += 1) {
        const [px, py] = toPx(hand.landmarks[i]);
        ctx.beginPath();
        ctx.arc(px, py, FINGERTIP_INDICES.has(i) ? 3.2 : 2.2, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? COLORS.ink : FINGERTIP_INDICES.has(i) ? COLORS.signal : COLORS.lock;
        ctx.fill();
      }
      this.drawHandLabel(ctx, hand, toPx);
    }
  }

  private drawHandLabel(
    ctx: CanvasRenderingContext2D,
    hand: HandTrack,
    toPx: (p: Vec3) => [number, number],
  ): void {
    const wrist = hand.landmarks[0];
    if (!wrist) return;
    const [wx, wy] = toPx(wrist);
    const side = hand.handedness === "Left" ? "L" : "R";
    const gesture = hand.gestureId ? (GESTURE_LABELS[hand.gestureId] ?? hand.gestureId) : null;
    const label = gesture ? `${side} · ${gesture} ${hand.gestureScore.toFixed(2)}` : `${side} · idle`;

    ctx.save();
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textBaseline = "middle";
    const metrics = ctx.measureText(label);
    const padding = 6;
    const boxW = metrics.width + padding * 2;
    const boxH = 20;
    const bx = Math.min(Math.max(wx - boxW / 2, 8), ctx.canvas.width / (window.devicePixelRatio || 1) - boxW - 8);
    const by = wy > 60 ? wy - 34 : wy + 22;
    ctx.fillStyle = "rgba(17, 18, 20, 0.82)";
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = COLORS.hairline;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);
    ctx.fillStyle =
      hand.state === "active" ? COLORS.signal : hand.state === "candidate" ? COLORS.warn : COLORS.ink;
    ctx.fillText(label, bx + padding, by + boxH / 2);
    ctx.restore();
  }
}
