import type {
  Delegate,
  MainToWorker,
  ModalitiesConfig,
  ModalityStatusEvent,
  VisionInitResult,
  VisionResult,
  WorkerToMain,
} from "./types";
import visionWorkerUrl from "./vision.worker.ts?worker&url";
import { trustedScriptUrl } from "../security/trustedTypes";
import { InFlightGate } from "./gate";

export interface VisionWorkerClientEvents {
  onResult?: (result: VisionResult) => void;
  onError?: (message: string, fatal: boolean) => void;
  onModalityStatus?: (status: ModalityStatusEvent) => void;
}

/**
 * Main-thread RPC wrapper around vision.worker.ts.
 * Enforces single-slot backpressure: at most one ImageBitmap is in flight.
 */
export class VisionWorkerClient {
  private worker: Worker | null = null;
  private readonly gate = new InFlightGate();
  private initPromise: Promise<VisionInitResult> | null = null;
  private disposed = false;
  private modalities: ModalitiesConfig = { face: false, pose: false };
  /** Cumulative frames skipped because the worker was still busy. */
  droppedFrames = 0;
  events: VisionWorkerClientEvents = {};

  private baseUrl(): string {
    const base = import.meta.env.BASE_URL ?? "/";
    return base.endsWith("/") ? base : `${base}/`;
  }

  init(preferredDelegate: Delegate = "GPU"): Promise<VisionInitResult> {
    if (this.initPromise) return this.initPromise;
    // `?worker&url` lets Vite bundle the worker; trustedScriptUrl satisfies
    // the CSP `require-trusted-types-for 'script'` sink on Worker creation.
    this.worker = new Worker(
      trustedScriptUrl(new URL(visionWorkerUrl, window.location.href).href),
      { type: "module" },
    );

    this.initPromise = new Promise<VisionInitResult>((resolve, reject) => {
      let settled = false;
      const worker = this.worker;
      if (!worker) {
        reject(new Error("Vision worker could not be created"));
        return;
      }

      worker.onmessage = (event: MessageEvent<WorkerToMain>) => {
        const message = event.data;
        switch (message.type) {
          case "READY": {
            if (!settled) {
              settled = true;
              resolve({ delegate: message.delegate, loadMs: message.loadMs });
            }
            break;
          }
          case "MODALITY_STATUS": {
            this.events.onModalityStatus?.({
              modality: message.modality,
              status: message.status,
              ...(message.delegate ? { delegate: message.delegate } : {}),
              ...(message.loadMs !== undefined ? { loadMs: message.loadMs } : {}),
              ...(message.message ? { message: message.message } : {}),
            });
            break;
          }
          case "RESULT": {
            this.gate.leave();
            this.events.onResult?.({
              hands: message.hands,
              face: message.face,
              pose: message.pose,
              timestamp: message.timestamp,
              inferMs: message.inferMs,
              delegate: message.delegate,
            });
            break;
          }
          case "ERROR": {
            if (message.fatal) {
              if (!settled) {
                settled = true;
                reject(new Error(message.message));
              }
            } else {
              this.gate.leave();
            }
            this.events.onError?.(message.message, message.fatal);
            break;
          }
        }
      };

      worker.onerror = (event: ErrorEvent) => {
        const message = event.message || "Vision worker crashed";
        this.gate.leave();
        if (!settled) {
          settled = true;
          reject(new Error(message));
        }
        this.events.onError?.(message, true);
      };

      const initMessage: MainToWorker = {
        type: "INIT",
        baseUrl: this.baseUrl(),
        preferredDelegate,
      };
      worker.postMessage(initMessage);
    });

    return this.initPromise;
  }

  /**
   * Asks the worker to load or unload the optional Face/Pose models.
   * Safe to call before init: the request is posted to the worker queue.
   */
  setModalities(modalities: Partial<ModalitiesConfig>): void {
    this.modalities = {
      face: modalities.face ?? this.modalities.face,
      pose: modalities.pose ?? this.modalities.pose,
    };
    if (this.disposed || !this.worker) return;
    const message: MainToWorker = { type: "SET_MODALITIES", modalities: this.modalities };
    this.worker.postMessage(message);
  }

  get desiredModalities(): ModalitiesConfig {
    return { ...this.modalities };
  }

  /** Sets how often the Pose model runs (adaptive quality: 2–4). */
  setQuality(poseEveryN: number): void {
    if (this.disposed || !this.worker) return;
    const message: MainToWorker = {
      type: "SET_QUALITY",
      poseEveryN: Math.max(1, Math.round(poseEveryN)),
    };
    this.worker.postMessage(message);
  }

  /**
   * Schedules one frame if the worker is idle. Returns false when the frame
   * was dropped (backpressure) or the client is not ready.
   */
  processFrame(video: HTMLVideoElement, timestamp: number): boolean {
    if (this.disposed || !this.worker) return false;
    if (!this.gate.tryEnter()) {
      this.droppedFrames += 1;
      return false;
    }
    createImageBitmap(video)
      .then((bitmap) => {
        if (this.disposed || !this.worker) {
          bitmap.close();
          this.gate.leave();
          return;
        }
        const message: MainToWorker = { type: "DETECT", frame: bitmap, timestamp };
        this.worker.postMessage(message, [bitmap]);
      })
      .catch((error: unknown) => {
        this.gate.leave();
        const message = error instanceof Error ? error.message : "Unknown frame capture error";
        this.events.onError?.(`Could not capture camera frame: ${message}`, false);
      });
    return true;
  }

  get busy(): boolean {
    return this.gate.isInFlight;
  }

  dispose(): void {
    this.disposed = true;
    this.gate.reset();
    this.worker?.terminate();
    this.worker = null;
    this.initPromise = null;
  }
}
