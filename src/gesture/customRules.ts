/** Hysteresis tester for rule-based custom gesture definitions. Pure TS. */

export interface CustomRuleThresholds {
  enter: number;
  exit: number;
  cooldownMs: number;
}

export interface CustomRuleUpdate {
  active: boolean;
  started: boolean;
  completed: boolean;
  score: number;
}

/**
 * Applies enter/exit hysteresis and a cooldown to one score stream.
 * Used by Gesture Studio to test a saved rule against live landmarks or fixtures.
 */
export class CustomRuleTester {
  private active = false;
  private cooldownUntil = 0;

  constructor(private thresholds: CustomRuleThresholds) {}

  setThresholds(thresholds: CustomRuleThresholds): void {
    this.thresholds = thresholds;
  }

  reset(): void {
    this.active = false;
    this.cooldownUntil = 0;
  }

  evaluate(score: number, timestampMs: number): CustomRuleUpdate {
    let started = false;
    let completed = false;
    if (!this.active) {
      if (score >= this.thresholds.enter && timestampMs >= this.cooldownUntil) {
        this.active = true;
        started = true;
      }
    } else if (score < this.thresholds.exit) {
      this.active = false;
      completed = true;
      this.cooldownUntil = timestampMs + this.thresholds.cooldownMs;
    }
    return { active: this.active, started, completed, score };
  }

  isActive(): boolean {
    return this.active;
  }
}
