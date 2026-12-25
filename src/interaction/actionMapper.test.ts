import { describe, expect, it } from "vitest";
import { ActionMapper } from "./actionMapper";
import type { ActionMapping } from "./actionMapper";
import type { InteractionEvent } from "./events";

function mapping(partial: Partial<ActionMapping> = {}): ActionMapping {
  return {
    id: "m1",
    modality: "hand",
    gestureId: "pinch",
    actionId: "canvas.draw.toggle",
    experienceScope: "air-canvas",
    enabled: true,
    ...partial,
  };
}

describe("ActionMapper resolution", () => {
  it("resolves an enabled mapping for the matching modality, gesture, and scope", () => {
    const mapper = new ActionMapper([mapping()]);
    expect(mapper.resolve("hand", "pinch", "air-canvas")).toEqual({
      mappingId: "m1",
      modality: "hand",
      gestureId: "pinch",
      actionId: "canvas.draw.toggle",
      experienceScope: "air-canvas",
    });
  });

  it("ignores disabled mappings and non-matching inputs", () => {
    const mapper = new ActionMapper([mapping({ enabled: false }), mapping({ id: "m2", modality: "face" })]);
    expect(mapper.resolve("hand", "pinch", "air-canvas")).toBeNull();
    expect(mapper.resolve("hand", "open_palm", "air-canvas")).toBeNull();
    expect(mapper.resolve("hand", "pinch", "workspace")).toBeNull();
  });

  it("applies global (*) mappings and prefers an experience-scoped mapping", () => {
    const global = mapping({ id: "g1", experienceScope: "*", actionId: "workspace.pause" });
    const scoped = mapping({ id: "s1", experienceScope: "air-canvas", actionId: "canvas.draw.toggle" });
    const mapper = new ActionMapper([global, scoped]);
    expect(mapper.resolve("hand", "pinch", "air-canvas")?.actionId).toBe("canvas.draw.toggle");
    expect(mapper.resolve("hand", "pinch", "workspace")?.actionId).toBe("workspace.pause");
  });

  it("returns null for ambiguous enabled bindings in the same scope", () => {
    const mapper = new ActionMapper([
      mapping({ id: "a" }),
      mapping({ id: "b", actionId: "canvas.save" }),
    ]);
    expect(mapper.resolve("hand", "pinch", "air-canvas")).toBeNull();
  });

  it("resolves actions from interaction events", () => {
    const mapper = new ActionMapper([mapping()]);
    const event: InteractionEvent = {
      id: "e1",
      type: "GESTURE_STARTED",
      timestamp: 10,
      source: "hand",
      gestureId: "pinch",
      confidence: 0.9,
      state: "active",
    };
    expect(mapper.resolveEvent(event, "air-canvas")?.actionId).toBe("canvas.draw.toggle");
    expect(mapper.resolveEvent({ ...event, gestureId: undefined }, "air-canvas")).toBeNull();
  });
});

describe("ActionMapper conflict detection", () => {
  it("flags duplicate bindings for one gesture within a scope", () => {
    const mapper = new ActionMapper([
      mapping({ id: "a" }),
      mapping({ id: "b", actionId: "canvas.save" }),
      mapping({ id: "c", gestureId: "peace", actionId: "canvas.undo" }),
    ]);
    const conflicts = mapper.validate();
    expect(conflicts).toEqual([
      {
        kind: "duplicate-binding",
        scope: "air-canvas",
        modality: "hand",
        gestureId: "pinch",
        mappingIds: ["a", "b"],
      },
    ]);
  });

  it("ignores disabled mappings when checking conflicts", () => {
    const mapper = new ActionMapper([
      mapping({ id: "a" }),
      mapping({ id: "b", actionId: "canvas.save", enabled: false }),
    ]);
    expect(mapper.validate()).toEqual([]);
  });

  it("flags two gestures bound to the same destructive action in one scope", () => {
    const mapper = new ActionMapper([
      mapping({ id: "a", gestureId: "open_palm", actionId: "canvas.clear" }),
      mapping({ id: "b", gestureId: "peace", actionId: "canvas.clear" }),
    ]);
    const conflicts = mapper.validate();
    expect(conflicts).toEqual([
      {
        kind: "destructive-action",
        scope: "air-canvas",
        actionId: "canvas.clear",
        mappingIds: ["a", "b"],
      },
    ]);
  });

  it("does not flag the same action in different scopes", () => {
    const mapper = new ActionMapper([
      mapping({ id: "a", gestureId: "open_palm", actionId: "canvas.clear", experienceScope: "air-canvas" }),
      mapping({ id: "b", gestureId: "peace", actionId: "canvas.clear", experienceScope: "workspace" }),
    ]);
    expect(mapper.validate()).toEqual([]);
  });

  it("supports custom destructive action lists", () => {
    const mappings = [
      mapping({ id: "a", gestureId: "open_palm", actionId: "custom.wipe" }),
      mapping({ id: "b", gestureId: "peace", actionId: "custom.wipe" }),
    ];
    expect(new ActionMapper(mappings).validate()).toEqual([]);
    expect(new ActionMapper(mappings, { destructiveActions: ["custom.wipe"] }).validate()).toEqual([
      {
        kind: "destructive-action",
        scope: "air-canvas",
        actionId: "custom.wipe",
        mappingIds: ["a", "b"],
      },
    ]);
  });
});

describe("ActionMapper mutations", () => {
  it("adds, replaces, enables, disables, and removes mappings", () => {
    const mapper = new ActionMapper();
    mapper.addMapping(mapping({ id: "a" }));
    mapper.addMapping(mapping({ id: "a", actionId: "canvas.undo" }));
    expect(mapper.getMappings()).toHaveLength(1);
    expect(mapper.resolve("hand", "pinch", "air-canvas")?.actionId).toBe("canvas.undo");

    expect(mapper.setEnabled("a", false)).toBe(true);
    expect(mapper.resolve("hand", "pinch", "air-canvas")).toBeNull();
    expect(mapper.setEnabled("missing", true)).toBe(false);

    expect(mapper.removeMapping("a")).toBe(true);
    expect(mapper.removeMapping("a")).toBe(false);
    expect(mapper.getMappings()).toEqual([]);
  });

  it("setMappings and getMappings copy the records", () => {
    const source = [mapping({ id: "x" })];
    const mapper = new ActionMapper();
    mapper.setMappings(source);
    source[0].actionId = "changed.outside";
    const out = mapper.getMappings();
    out[0].actionId = "changed.copy";
    expect(mapper.getMappings()[0].actionId).toBe("canvas.draw.toggle");
  });
});
