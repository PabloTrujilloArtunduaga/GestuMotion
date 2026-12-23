import type { Delegate, MainToWorker, VisionInitResult, VisionResult, WorkerToMain } from "./types";
import { InFlightGate } from "./gate";

export interface VisionWorkerClientEvents {
  onResult?: (result: VisionResult) => void;
  onError?: (message: string, fatal: boolean) => void;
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
  /** Cumulative frames skipped because the worker was still busy. */
  droppedFrames = 0;
  events: VisionWorkerClientEvents = {};

  private baseUrl(): string {
    const base = import.meta.env.BASE_URL ?? "/";
    return base.endsWith("/") ? base : `${base}/`;
  }

  init(preferredDelegate: Delegate = "GPU"): Promise<VisionInitResult> {
    if (this.initPromise) return this.initPromise;
    this.worker = new Worker(new URL("./vision.worker.ts", import.meta.url), { type: "module" });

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
          case "RESULT": {
            this.gate.leave();
            this.events.onResult?.({
              hands: message.hands,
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
