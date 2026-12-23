export type DeviceTier = "low" | "mid" | "high";

export interface CapabilityReport {
  secureContext: boolean;
  getUserMedia: boolean;
  workers: boolean;
  offscreenCanvas: boolean;
  webgl2: boolean;
  webgpu: boolean;
  tier: DeviceTier;
}

function hasWebGL2(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return canvas.getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

function detectTier(): DeviceTier {
  const cores = typeof navigator !== "undefined" ? (navigator.hardwareConcurrency ?? 4) : 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (cores >= 8 && memory >= 8) return "high";
  if (cores >= 4 && memory >= 4) return "mid";
  return "low";
}

/** Runtime feature probe used to explain fallbacks and tune capture resolution. */
export function probeCapabilities(): CapabilityReport {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  return {
    secureContext: typeof window !== "undefined" ? window.isSecureContext : false,
    getUserMedia: !!nav?.mediaDevices?.getUserMedia,
    workers: typeof Worker !== "undefined",
    offscreenCanvas: typeof OffscreenCanvas !== "undefined",
    webgl2: hasWebGL2(),
    webgpu: !!nav && "gpu" in nav,
    tier: detectTier(),
  };
}
