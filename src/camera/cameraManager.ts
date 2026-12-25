export type CameraErrorCode = "insecure" | "unsupported" | "denied" | "not-found" | "busy" | "unknown";

export class CameraError extends Error {
  constructor(
    public readonly code: CameraErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CameraError";
  }
}

function mapCameraError(error: unknown): CameraError {
  if (error instanceof CameraError) return error;
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return new CameraError("denied", "Camera permission was denied. You can still use GestuMotion without a camera.");
    case "NotFoundError":
    case "DevicesNotFoundError":
      return new CameraError("not-found", "No camera was found on this device.");
    case "NotReadableError":
    case "TrackStartError":
      return new CameraError("busy", "The camera is busy in another application or could not be started.");
    default:
      return new CameraError("unknown", "The camera could not be started. Check your browser settings and try again.");
  }
}

/**
 * Owns the explicit camera lifecycle: permission on user gesture only,
 * device selection, clean track stop (releases hardware LED), and track.onended.
 */
export class CameraManager {
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private video: HTMLVideoElement | null = null;
  /** Fired when the active track ends unexpectedly (device unplug, permission revoke). */
  onEnded: (() => void) | null = null;

  constructor(private preferredResolution: { width: number; height: number } = { width: 640, height: 480 }) {}

  /** Sets the capture resolution used on the next start (adaptive quality). */
  setResolution(resolution: { width: number; height: number }): void {
    this.preferredResolution = { ...resolution };
  }

  attachVideo(video: HTMLVideoElement): void {
    this.video = video;
  }

  get active(): boolean {
    return this.stream !== null;
  }

  async start(deviceId?: string): Promise<MediaStream> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new CameraError("unsupported", "This browser does not support camera access.");
    }
    if (typeof window !== "undefined" && !window.isSecureContext) {
      throw new CameraError("insecure", "Camera access requires HTTPS or localhost.");
    }

    this.stop();

    const videoConstraints: MediaTrackConstraints = {
      width: { ideal: this.preferredResolution.width },
      height: { ideal: this.preferredResolution.height },
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    } catch (error) {
      throw mapCameraError(error);
    }

    this.stream = stream;
    const track = stream.getVideoTracks()[0] ?? null;
    this.track = track;

    if (track) {
      track.addEventListener("ended", this.handleTrackEnded, { once: true });
    }

    if (this.video) {
      this.video.srcObject = stream;
      try {
        await this.video.play();
      } catch {
        // Autoplay can reject in rare cases; frames still decode once visible.
      }
    }

    return stream;
  }

  private handleTrackEnded = (): void => {
    this.stop();
    this.onEnded?.();
  };

  stop(): void {
    if (this.track) {
      this.track.removeEventListener("ended", this.handleTrackEnded);
      try {
        this.track.stop();
      } catch {
        // track already stopped
      }
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    this.track = null;
    this.stream = null;
    if (this.video) {
      this.video.srcObject = null;
    }
  }

  async listDevices(): Promise<MediaDeviceInfo[]> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === "videoinput");
    } catch {
      return [];
    }
  }
}
