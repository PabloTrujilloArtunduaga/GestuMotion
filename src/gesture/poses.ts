import { clamp01, remap01 } from "./normalize";
import type { HandFeatures, HandPoseId, PoseScores } from "./types";

function mean(...values: number[]): number {
  let sum = 0;
  for (const v of values) sum += v;
  return values.length ? sum / values.length : 0;
}

function geometricMean(...values: number[]): number {
  if (!values.length) return 0;
  let product = 1;
  for (const v of values) product *= Math.max(v, 0);
  return Math.pow(product, 1 / values.length);
}

/**
 * Rule-based static hand pose scorers. Every score is continuous in [0, 1].
 * Scores are deterministic and work only on normalized features.
 */
export function scoreHandPoses(f: HandFeatures): PoseScores {
  const { thumb, index, middle, ring, pinky } = f.extension;
  const cIndex = 1 - index;
  const cMiddle = 1 - middle;
  const cRing = 1 - ring;
  const cPinky = 1 - pinky;

  // Suppress pointing scores when the thumb and index tips are close (pinch).
  const pinchGate = remap01(f.pinchDistance, 0.38, 0.58);

  const fourFingerExtension = mean(index, middle, ring, pinky);
  const minFourExtension = Math.min(index, middle, ring, pinky);
  const openPalm =
    (0.5 * fourFingerExtension + 0.5 * minFourExtension) * (0.7 + 0.3 * thumb);

  const fourFingerCurl = mean(cIndex, cMiddle, cRing, cPinky);
  const allFingerCurl = geometricMean(cIndex, cMiddle, cRing, cPinky);
  // A pinch or neutral hand holds the thumb out, so an extended thumb must suppress the fist score.
  const closedFist = (0.5 * fourFingerCurl + 0.5 * allFingerCurl) * (1 - 0.6 * thumb);

  const indexPoint =
    index * mean(cMiddle, cRing, cPinky) * pinchGate;

  const pinch = f.pinchScore * (0.85 + 0.15 * mean(index, middle));

  const peace = mean(index, middle) * mean(cRing, cPinky) * (1 - 0.4 * f.pinchScore);

  const verticalUp = remap01(f.thumbVertical, 0.45, 0.9);
  const verticalDown = remap01(-f.thumbVertical, 0.2, 0.65);
  const fourFingerCurlAvg = mean(cIndex, cMiddle, cRing, cPinky);
  const thumbUp = thumb * fourFingerCurlAvg * verticalUp;
  const thumbDown = thumb * fourFingerCurlAvg * verticalDown;

  const raw: Record<HandPoseId, number> = {
    open_palm: openPalm,
    closed_fist: closedFist,
    index_point: indexPoint,
    pinch,
    peace,
    thumb_up: thumbUp,
    thumb_down: thumbDown,
  };

  const scores = {} as PoseScores;
  (Object.keys(raw) as HandPoseId[]).forEach((id) => {
    scores[id] = clamp01(raw[id]);
  });
  return scores;
}
