import { clamp01, distance, remap01 } from "./normalize";
import type { HandFeatures, Vec3 } from "./types";

/** Landmark index chains from base to tip for each finger. */
export const FINGER_CHAINS = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
} as const;

type FingerName = keyof typeof FINGER_CHAINS;

/**
 * Straightness = direct base→tip distance / summed segment lengths.
 * 1 = fully straight, lower = curled.
 */
export function chainStraightness(points: readonly Vec3[], chain: readonly number[]): number {
  let pathLength = 0;
  for (let i = 1; i < chain.length; i += 1) {
    pathLength += distance(points[chain[i - 1]], points[chain[i]]);
  }
  if (pathLength < 1e-6) return 0;
  const direct = distance(points[chain[0]], points[chain[chain.length - 1]]);
  return clamp01(direct / pathLength);
}

// Straightness → extension: fully straight ≈ 1.0, fully curled (fist) ≈ 0.64.
const EXTENSION_REMAP: Record<FingerName, [number, number]> = {
  thumb: [0.68, 0.97],
  index: [0.66, 0.99],
  middle: [0.66, 0.99],
  ring: [0.66, 0.99],
  pinky: [0.66, 0.99],
};

/**
 * Extracts deterministic gesture features.
 * @param imagePoints smoothed image-normalized landmarks (for vertical thumb checks)
 * @param worldPoints normalized world landmarks (wrist at origin, palm scale 1)
 */
export function extractFeatures(imagePoints: readonly Vec3[], worldPoints: readonly Vec3[]): HandFeatures {
  const extension = {} as HandFeatures["extension"];
  (Object.keys(FINGER_CHAINS) as FingerName[]).forEach((finger) => {
    const straightness = chainStraightness(worldPoints, FINGER_CHAINS[finger]);
    const [lo, hi] = EXTENSION_REMAP[finger];
    extension[finger] = remap01(straightness, lo, hi);
  });

  // Pinch: normalized distance between thumb tip (4) and index tip (8).
  // With palm scale = 1: touching ≈ 0.2–0.35, open hand ≈ 0.9–1.5.
  const pinchDistance = distance(worldPoints[4], worldPoints[8]);
  const pinchScore = clamp01(remap01(0.75 - pinchDistance, 0, 0.5));

  // Thumb vertical offset relative to wrist in image space (+ = thumb above wrist).
  const palmImageScale = Math.max(distance(imagePoints[0], imagePoints[9]), 1e-6);
  const thumbVertical = (imagePoints[0].y - imagePoints[4].y) / palmImageScale;

  return { extension, pinchDistance, pinchScore, thumbVertical };
}
