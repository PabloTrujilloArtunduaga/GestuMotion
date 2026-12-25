import { describe, expect, it } from "vitest";
import { CustomRuleTester } from "./customRules";

describe("custom rule tester", () => {
  it("uses enter/exit hysteresis and a cooldown", () => {
    const tester = new CustomRuleTester({ enter: 0.7, exit: 0.4, cooldownMs: 200 });
    expect(tester.evaluate(0.6, 0).active).toBe(false);
    expect(tester.evaluate(0.75, 100).started).toBe(true);
    expect(tester.evaluate(0.6, 150).active).toBe(true);
    expect(tester.evaluate(0.3, 200).completed).toBe(true);
    // Inside cooldown: a high score cannot start the rule again yet.
    expect(tester.evaluate(0.9, 300).started).toBe(false);
    expect(tester.evaluate(0.9, 401).started).toBe(true);
  });

  it("resets active state", () => {
    const tester = new CustomRuleTester({ enter: 0.6, exit: 0.4, cooldownMs: 0 });
    tester.evaluate(0.8, 0);
    tester.reset();
    expect(tester.isActive()).toBe(false);
    expect(tester.evaluate(0.5, 10).active).toBe(false);
  });
});
