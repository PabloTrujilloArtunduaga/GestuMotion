import type { HandTrack } from "./types";

/**
 * Mutable 30–60 Hz tracking state. Read directly by canvas/WebGL loops.
 * Never stored in React state.
 */
export interface TrackingBuffer {
  timestamp: number;
  hands: HandTrack[];
  /** Increments on every written frame so renderers can skip stale work. */
  revision: number;
}

export function createTrackingBuffer(): TrackingBuffer {
  return { timestamp: 0, hands: [], revision: 0 };
}

export function clearTrackingBuffer(buffer: TrackingBuffer): void {
  buffer.timestamp = 0;
  buffer.hands = [];
  buffer.revision += 1;
}
