import { HAND_POSES } from "./types";
import type { GestureLifecycle, HandPoseId, PoseScores } from "./types";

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

export interface GestureTransition {
  type: GestureTransitionType;
  gestureId: HandPoseId;
  confidence: number;
  timestamp: number;
}

export interface GestureMachineState {
  state: GestureLifecycle;
  /** Active gesture, or the current candidate while in `candidate`. */
  gestureId: HandPoseId | null;
  score: number;
  scores: PoseScores;
}

function emptyScores(): PoseScores {
  const scores = {} as PoseScores;
  for (const id of HAND_POSES) scores[id] = 0;
  return scores;
}

function bestOf(scores: PoseScores): { id: HandPoseId; score: number } {
  let bestId: HandPoseId = HAND_POSES[0];
  let bestScore = -1;
  for (const id of HAND_POSES) {
    const s = scores[id] ?? 0;
    if (s > bestScore) {
      bestScore = s;
      bestId = id;
    }
  }
  return { id: bestId, score: bestScore };
}

/**
 * Per-hand gesture lifecycle:
 * IDLE → CANDIDATE (score ≥ enter) → ACTIVE (held ≥ debounceMs) → COOLDOWN (score < exit).
 * Tracking loss calls cancel() and never emits "completed".
 */
export class GestureStateMachine {
  private lifecycle: GestureLifecycle = "idle";
  private activeId: HandPoseId | null = null;
  private candidateId: HandPoseId | null = null;
  private candidateSince = 0;
  private cooldownUntil = 0;
  private activeScore = 0;
  private bestScore = 0;
  private lastScores: PoseScores = emptyScores();

  constructor(private config: GestureConfig = DEFAULT_GESTURE_CONFIG) {}

  setConfig(config: GestureConfig): void {
    this.config = config;
  }

  update(scores: PoseScores, timestamp: number): GestureTransition[] {
    const transitions: GestureTransition[] = [];
    this.lastScores = scores;
    const best = bestOf(scores);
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
            gestureId: this.activeId,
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

        // Takeover: a competing pose must beat the active pose by `margin`.
        const challenger = bestOf(scores);
        if (
          challenger.id !== activeId &&
          challenger.score >= this.config.enter &&
          challenger.score - activeScore >= this.config.margin
        ) {
          transitions.push({
            type: "completed",
            gestureId: activeId,
            confidence: activeScore,
            timestamp,
          });
          this.activeId = null;
          this.lifecycle = "candidate";
          this.candidateId = challenger.id;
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
  cancel(timestamp: number): GestureTransition[] {
    const transitions: GestureTransition[] = [];
    if (this.lifecycle === "active" && this.activeId) {
      transitions.push({
        type: "cancelled",
        gestureId: this.activeId,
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

  getState(): GestureMachineState {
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
