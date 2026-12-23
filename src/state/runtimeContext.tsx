import { createContext, useContext } from "react";
import type { TrackingBuffer } from "../gesture/trackingBuffer";
import type { InteractionEventBus } from "../interaction/eventBus";
import type { CapabilityReport } from "../vision/capabilityProbe";

/**
 * Minimal imperative runtime surface exposed to experiences.
 * No MediaPipe, worker, or raw camera types leak through this boundary.
 */
export interface AppRuntime {
  readonly eventBus: InteractionEventBus;
  readonly buffer: TrackingBuffer;
  readonly capabilities: CapabilityReport;
  enableCamera(deviceId?: string): Promise<void>;
  disableCamera(): void;
  setStageCanvas(canvas: HTMLCanvasElement | null): void;
}

export const RuntimeContext = createContext<AppRuntime | null>(null);

export function useRuntime(): AppRuntime {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error("useRuntime must be used inside RuntimeContext.Provider");
  return runtime;
}
