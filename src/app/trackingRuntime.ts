import { CameraManager, CameraError } from "../camera/cameraManager";
import { GestureEngine } from "../gesture/engine";
import type { GestureTransitionType } from "../gesture/stateMachine";
import { clearTrackingBuffer, createTrackingBuffer } from "../gesture/trackingBuffer";
import type { TrackingBuffer } from "../gesture/trackingBuffer";
import { POSE_LABELS } from "../gesture/types";
import type { Handedness, HandTrack, Vec3 } from "../gesture/types";
import { createEventId, InteractionEventBus } from "../interaction/eventBus";
import type {
  GestureLifecycleState,
  InteractionEvent,
  InteractionEventType,
} from "../interaction/events";
import { useUiStore } from "../state/store";
import type { ActiveGestureHud, EventLogKind } from "../state/store";
import { probeCapabilities } from "../vision/capabilityProbe";
import type { CapabilityReport } from "../vision/capabilityProbe";
import { VisionWorkerClient } from "../vision/workerClient";
import type { VisionResult } from "../vision/types";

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

function describeEvent(event: InteractionEvent): { kind: EventLogKind; summary: string } {
  if (event.type.startsWith("GESTURE_")) {
    const label = event.gestureId ? (POSE_LABELS[event.gestureId as keyof typeof POSE_LABELS] ?? event.gestureId) : "—";
    return {
      kind: "gesture",
      summary: `${label} · ${event.handedness ?? "—"} · ${event.confidence.toFixed(2)}`,
    };
  }
  if (event.type === "HAND_DETECTED") {
    return { kind: "tracking", summary: `${event.handedness ?? "Hand"} hand detected` };
  }
  if (event.type === "HAND_LOST") {
    return { kind: "tracking", summary: `${event.handedness ?? "Hand"} hand lost` };
  }
  return { kind: "system", summary: event.gestureId ?? event.type };
}

/**
 * Main-thread orchestrator: camera → vision worker → gesture engine → event bus → HUD.
 * High-frequency data stays in `buffer`; React receives throttled snapshots only.
 */
export class TrackingRuntime {
  readonly eventBus = new InteractionEventBus();
  readonly buffer: TrackingBuffer = createTrackingBuffer();
  readonly capabilities: CapabilityReport = probeCapabilities();

  private readonly camera = new CameraManager();
  private readonly engine = new GestureEngine();
  private readonly video: HTMLVideoElement;
  private workerClient: VisionWorkerClient | null = null;
  private workerReady = false;
  private stageCanvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private mounted = false;
  private generation = 0;
  private lastVideoTime = -1;
  private lastDetectTs = 0;
  private resultTimes: number[] = [];
  private renderTimes: number[] = [];
  private lastLatencyMs = 0;
  private lastInferMs = 0;
  private lastHudPush = 0;
  private lastTelemetryPush = 0;
  private unsubscribeStore: (() => void) | null = null;
  private currentStageGeometry: { dx: number; dy: number; dw: number; dh: number; mirror: boolean } | null = null;

  constructor() {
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
    });

    this.rafId = requestAnimationFrame(this.loop);
  }

  dispose(): void {
    this.mounted = false;
    this.generation += 1;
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

  /* ---------- Camera & worker ---------- */

  async enableCamera(deviceId?: string): Promise<void> {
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
    this.camera.stop();
    this.cancelTracking(performance.now(), true);
    useUiStore.getState().setCameraState("idle", null);
  }

  private async ensureWorker(): Promise<void> {
    if (this.workerReady && this.workerClient) return;
    if (!this.workerClient) {
      const client = new VisionWorkerClient();
      client.events = {
        onResult: (result) => this.handleResult(result),
        onError: (message, fatal) => this.handleWorkerError(message, fatal),
      };
      this.workerClient = client;
    }
    try {
      const info = await this.workerClient.init("GPU");
      useUiStore.getState().setModelInfo(info.delegate, info.loadMs);
      this.workerReady = true;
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
    useUiStore.getState().setCameraState("error", `Hand tracking stopped: ${message}`);
  }

  /* ---------- Frame handling ---------- */

  private handleResult(result: VisionResult): void {
    if (!this.camera.active) return;
    const now = performance.now();
    this.lastLatencyMs = Math.max(0, now - result.timestamp);
    this.lastInferMs = result.inferMs;
    this.resultTimes.push(now);
    this.trimWindow(this.resultTimes, now, 1000);

    const engineResult = this.engine.process(result.hands, result.timestamp);
    this.buffer.timestamp = engineResult.timestamp;
    this.buffer.hands = engineResult.hands;
    this.buffer.revision += 1;

    for (const { handedness, transition } of engineResult.transitions) {
      const mapping = TRANSITION_EVENT[transition.type];
      const hand = engineResult.hands.find((h) => h.handedness === handedness);
      this.emit({
        type: mapping.type,
        timestamp: transition.timestamp,
        source: "hand",
        handedness,
        gestureId: transition.gestureId,
        coordinates: hand ? this.toNormalizedPoint(palmCenter(hand.landmarks)) : undefined,
        confidence: transition.confidence,
        state: mapping.state,
      });
    }

    for (const handedness of engineResult.handsDetected) {
      const hand = engineResult.hands.find((h) => h.handedness === handedness);
      this.emit({
        type: "HAND_DETECTED",
        timestamp: engineResult.timestamp,
        source: "hand",
        handedness,
        confidence: hand?.score ?? 1,
        state: "idle",
      });
    }

    for (const handedness of engineResult.handsLost) {
      this.emit({
        type: "HAND_LOST",
        timestamp: engineResult.timestamp,
        source: "hand",
        handedness,
        confidence: 0,
        state: "idle",
      });
    }
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden && this.camera.active) {
      // Cancel transient gestures when the tab is hidden; never emit "completed".
      this.cancelTracking(performance.now(), false);
    }
  };

  private cancelTracking(timestamp: number, emitHandLost: boolean): void {
    const tracked = this.buffer.hands.map((h) => h.handedness);
    const transitions = this.engine.cancelAll(timestamp);
    for (const { handedness, transition } of transitions) {
      this.emit({
        type: "GESTURE_CANCELLED",
        timestamp,
        source: "hand",
        handedness,
        gestureId: transition.gestureId,
        confidence: transition.confidence,
        state: "cancelled",
      });
    }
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
    handedness?: Handedness;
    gestureId?: string;
    coordinates?: InteractionEvent["coordinates"];
    confidence: number;
    state: GestureLifecycleState;
  }): void {
    const event: InteractionEvent = {
      id: createEventId(input.timestamp),
      type: input.type,
      timestamp: input.timestamp,
      source: input.source,
      ...(input.handedness ? { handedness: input.handedness } : {}),
      ...(input.gestureId ? { gestureId: input.gestureId } : {}),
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
  }

  /* ---------- Main loop ---------- */

  private loop = (now: number): void => {
    if (!this.mounted) return;
    this.rafId = requestAnimationFrame(this.loop);

    // 1. Schedule inference when a new video frame is available and the worker is idle.
    if (
      this.camera.active &&
      this.workerReady &&
      this.workerClient &&
      this.video.readyState >= 2 &&
      !document.hidden
    ) {
      const videoTime = this.video.currentTime;
      if (videoTime !== this.lastVideoTime) {
        this.lastVideoTime = videoTime;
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
      this.pushHud();
    }
    if (now - this.lastTelemetryPush >= 250) {
      this.lastTelemetryPush = now;
      this.pushTelemetry(now);
    }
  };

  private trimWindow(times: number[], now: number, windowMs: number): void {
    while (times.length > 0 && now - times[0] > windowMs) times.shift();
  }

  private pushHud(): void {
    const hands = this.buffer.hands;
    let active: ActiveGestureHud | null = null;
    for (const hand of hands) {
      if (hand.state === "active" && hand.gestureId) {
        if (!active || hand.gestureScore > active.score) {
          active = {
            gestureId: hand.gestureId,
            score: hand.gestureScore,
            state: "active",
            handedness: hand.handedness,
          };
        }
      }
    }
    if (!active) {
      for (const hand of hands) {
        if (hand.state === "candidate" && hand.gestureId) {
          if (!active || hand.gestureScore > active.score) {
            active = {
              gestureId: hand.gestureId,
              score: hand.gestureScore,
              state: "candidate",
              handedness: hand.handedness,
            };
          }
        }
      }
    }

    useUiStore.getState().setHud({
      handsTracked: hands.length,
      activeGesture: active,
      handHud: hands.map((hand) => ({
        handedness: hand.handedness,
        state: hand.state,
        gestureId: hand.gestureId,
        score: hand.gestureScore,
        scores: hand.scores,
      })),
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
    const gesture = hand.gestureId ? (POSE_LABELS[hand.gestureId] ?? hand.gestureId) : null;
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
