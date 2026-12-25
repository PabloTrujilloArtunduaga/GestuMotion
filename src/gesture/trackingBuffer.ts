import type { FaceTrack, HandTrack, PoseTrack } from "./types";

/**
 * Mutable 30–60 Hz tracking state. Read directly by canvas/WebGL loops.
 * Never stored in React state.
 */
export interface TrackingBuffer {
  timestamp: number;
  hands: HandTrack[];
  face: FaceTrack | null;
  pose: PoseTrack | null;
  /** Increments on every written frame so renderers can skip stale work. */
  revision: number;
}

export function createTrackingBuffer(): TrackingBuffer {
  return { timestamp: 0, hands: [], face: null, pose: null, revision: 0 };
}

export function clearTrackingBuffer(buffer: TrackingBuffer): void {
  buffer.timestamp = 0;
  buffer.hands = [];
  buffer.face = null;
  buffer.pose = null;
  buffer.revision += 1;
}
