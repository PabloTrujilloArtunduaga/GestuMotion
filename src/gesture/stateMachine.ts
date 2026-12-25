import { ALL_GESTURES } from "./types";
import type { GestureId, GestureLifecycle } from "./types";

export interface GestureConfig {
  enter: number;
  exit: number;
  margin: number;
  debounceMs: number;
  cooldownMs: number;
}

export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  enter: 0.65,
  exit: 0.45,
  margin: 0.08,
  debounceMs: 70,
  cooldownMs: 150,
};

export type GestureTransitionType = "started" | "completed" | "cancelled";

export type ScoreMap = Record<string, number>;

export interface GestureTransition<T extends string = GestureId> {
  type: GestureTransitionType;
  gestureId: T;
  confidence: number;
  timestamp: number;
}

export interface GestureMachineState<T extends string = GestureId> {
  state: GestureLifecycle;
  /** Active gesture, or the current candidate while in `candidate`. */
  gestureId: T | null;
  score: number;
  scores: ScoreMap;
}

function bestOf<T extends string>(scores: ScoreMap, ids: readonly T[]): { id: T; score: number } {
  let bestId = ids[0] as T;
  let bestScore = -Infinity;
  for (const id of ids) {
    const s = scores[id] ?? 0;
    if (s > bestScore) {
      bestScore = s;
      bestId = id;
    }
  }
  return { id: bestId, score: bestScore === -Infinity ? 0 : bestScore };
}

/**
 * Gesture lifecycle (static poses and dynamic motions share this pipeline):
 * IDLE → CANDIDATE (score ≥ enter) → ACTIVE (held ≥ debounceMs) → COOLDOWN (score < exit).
 * Tracking loss calls cancel() and never emits "completed".
 */
export class GestureStateMachine<T extends string = GestureId> {
  private lifecycle: GestureLifecycle = "idle";
  private activeId: T | null = null;
  private candidateId: T | null = null;
  private candidateSince = 0;
  private cooldownUntil = 0;
  private activeScore = 0;
  private bestScore = 0;
  private lastScores: ScoreMap = {};

  constructor(
    private config: GestureConfig = DEFAULT_GESTURE_CONFIG,
    private readonly knownIds: readonly T[] = ALL_GESTURES as unknown as readonly T[],
  ) {}

  setConfig(config: GestureConfig): void {
    this.config = config;
  }

  update(scores: ScoreMap, timestamp: number): GestureTransition<T>[] {
    const transitions: GestureTransition<T>[] = [];
    this.lastScores = scores;
    const best = bestOf(scores, this.knownIds);
    this.bestScore = best.score;

    switch (this.lifecycle) {
      case "idle": {
        if (best.score >= this.config.enter) {
          this.lifecycle = "candidate";
          this.candidateId = best.id;
          this.candidateSince = timestamp;
        }
        break;
      }
      case "candidate": {
        if (best.score < this.config.enter) {
          this.lifecycle = "idle";
          this.candidateId = null;
          break;
        }
        if (best.id !== this.candidateId) {
          this.candidateId = best.id;
          this.candidateSince = timestamp;
          break;
        }
        if (timestamp - this.candidateSince >= this.config.debounceMs) {
          this.lifecycle = "active";
          this.activeId = this.candidateId;
          this.activeScore = best.score;
          transitions.push({
            type: "started",
            gestureId: this.activeId as T,
            confidence: best.score,
            timestamp,
          });
        }
        break;
      }
      case "active": {
        const activeId = this.activeId;
        if (!activeId) {
          this.lifecycle = "idle";
          break;
        }
        const activeScore = scores[activeId] ?? 0;
        this.activeScore = activeScore;

        // Takeover: a competing gesture must beat the active one by `margin`.
        if (
          best.id !== activeId &&
          best.score >= this.config.enter &&
          best.score - activeScore >= this.config.margin
        ) {
          transitions.push({
            type: "completed",
            gestureId: activeId,
            confidence: activeScore,
            timestamp,
          });
          this.activeId = null;
          this.lifecycle = "candidate";
          this.candidateId = best.id;
          this.candidateSince = timestamp;
          break;
        }

        if (activeScore < this.config.exit) {
          transitions.push({
            type: "completed",
            gestureId: activeId,
            confidence: activeScore,
            timestamp,
          });
          this.activeId = null;
          this.lifecycle = "cooldown";
          this.cooldownUntil = timestamp + this.config.cooldownMs;
        }
        break;
      }
      case "cooldown": {
        if (timestamp >= this.cooldownUntil) {
          this.lifecycle = "idle";
        }
        break;
      }
    }

    return transitions;
  }

  /** Tracking loss, tab hidden, camera stop, or experience switch. */
  cancel(timestamp: number): GestureTransition<T>[] {
    const transitions: GestureTransition<T>[] = [];
    if (this.lifecycle === "active" && this.activeId) {
      transitions.push({
        type: "cancelled",
        gestureId: this.activeId as T,
        confidence: this.activeScore,
        timestamp,
      });
    }
    this.lifecycle = "idle";
    this.activeId = null;
    this.candidateId = null;
    this.candidateSince = 0;
    this.cooldownUntil = 0;
    this.activeScore = 0;
    return transitions;
  }

  getState(): GestureMachineState<T> {
    const gestureId =
      this.lifecycle === "active"
        ? this.activeId
        : this.lifecycle === "candidate"
          ? this.candidateId
          : null;
    return {
      state: this.lifecycle,
      gestureId,
      score: gestureId ? (this.lastScores[gestureId] ?? 0) : this.bestScore,
      scores: this.lastScores,
    };
  }
}
