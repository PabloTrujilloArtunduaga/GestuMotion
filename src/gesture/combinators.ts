import { clamp01 } from "./normalize";
import { DEFAULT_GESTURE_CONFIG, GestureStateMachine } from "./stateMachine";
import type { GestureConfig, GestureTransition } from "./stateMachine";
import { COMBINATOR_GESTURES } from "./types";
import type { CombinatorGestureId, GestureId, GestureLifecycle } from "./types";

export type CombinatorSource = "hand" | "face" | "pose";

export interface CombinatorGroup {
  source: CombinatorSource;
  /** Any gesture in the group can satisfy the term (max score wins). */
  gestures: readonly GestureId[];
}

/**
 * Declarative multi-modal combinations. Each group takes the highest score of
 * its listed gestures; the combinator score is the geometric mean of the group
 * scores (a soft AND, so one modality alone never triggers it).
 */
export interface CombinatorDefinition {
  id: CombinatorGestureId;
  groups: readonly CombinatorGroup[];
}

export const COMBINATORS: readonly CombinatorDefinition[] = [
  {
    id: "combo_tilt_pinch",
    groups: [
      { source: "face", gestures: ["head_tilt_left", "head_tilt_right"] },
      { source: "hand", gestures: ["pinch"] },
    ],
  },
  {
    id: "combo_raised_palm",
    groups: [
      { source: "pose", gestures: ["arm_raise_left", "arm_raise_right"] },
      { source: "hand", gestures: ["open_palm"] },
    ],
  },
];

export interface CombinatorInput {
  hand?: Record<string, number>;
  face?: Record<string, number>;
  pose?: Record<string, number>;
}

export function emptyCombinatorScores(): Record<CombinatorGestureId, number> {
  const scores = {} as Record<CombinatorGestureId, number>;
  for (const id of COMBINATOR_GESTURES) scores[id] = 0;
  return scores;
}

export function scoreCombinators(input: CombinatorInput): Record<CombinatorGestureId, number> {
  const scores = emptyCombinatorScores();
  for (const definition of COMBINATORS) {
    let product = 1;
    for (const group of definition.groups) {
      const sourceScores = input[group.source];
      let best = 0;
      for (const gesture of group.gestures) {
        const value = sourceScores?.[gesture] ?? 0;
        if (value > best) best = value;
      }
      product *= clamp01(best);
    }
    scores[definition.id] = clamp01(Math.pow(product, 1 / Math.max(1, definition.groups.length)));
  }
  return scores;
}

export interface CombinatorUpdate {
  scores: Record<CombinatorGestureId, number>;
  state: GestureLifecycle;
  gestureId: CombinatorGestureId | null;
  gestureScore: number;
  transitions: GestureTransition<CombinatorGestureId>[];
}

export class CombinatorTracker {
  private machine: GestureStateMachine<CombinatorGestureId>;

  constructor(config: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.machine = new GestureStateMachine<CombinatorGestureId>(config, COMBINATOR_GESTURES);
  }

  setConfig(config: GestureConfig): void {
    this.machine.setConfig(config);
  }

  update(input: CombinatorInput, timestampMs: number): CombinatorUpdate {
    const scores = scoreCombinators(input);
    const transitions = this.machine.update(scores, timestampMs);
    const state = this.machine.getState();
    return {
      scores,
      state: state.state,
      gestureId: state.gestureId,
      gestureScore: state.score,
      transitions,
    };
  }

  cancel(timestampMs: number): GestureTransition<CombinatorGestureId>[] {
    return this.machine.cancel(timestampMs);
  }
}
