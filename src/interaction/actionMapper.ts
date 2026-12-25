import type { InteractionEvent, Modality } from "./events";

export const GLOBAL_SCOPE = "*";

export const DEFAULT_DESTRUCTIVE_ACTIONS: readonly string[] = [
  "canvas.clear",
  "workspace.reset",
  "data.deleteAll",
];

export interface ActionMapping {
  id: string;
  modality: Modality;
  gestureId: string;
  actionId: string;
  /** Experience id, or "*" for every experience. */
  experienceScope: string;
  enabled: boolean;
}

export interface ResolvedAction {
  mappingId: string;
  modality: Modality;
  gestureId: string;
  actionId: string;
  experienceScope: string;
}

export type MappingConflict =
  | {
      kind: "duplicate-binding";
      scope: string;
      modality: Modality;
      gestureId: string;
      mappingIds: string[];
    }
  | {
      kind: "destructive-action";
      scope: string;
      actionId: string;
      mappingIds: string[];
    };

export interface ActionMapperOptions {
  destructiveActions?: Iterable<string>;
}

function toResolved(mapping: ActionMapping): ResolvedAction {
  return {
    mappingId: mapping.id,
    modality: mapping.modality,
    gestureId: mapping.gestureId,
    actionId: mapping.actionId,
    experienceScope: mapping.experienceScope,
  };
}

/**
 * Maps { modality, gestureId } to a user-configured action.
 * Includes conflict detection for ambiguous gesture bindings and for two
 * gestures bound to the same destructive action within one scope.
 */
export class ActionMapper {
  private mappings: ActionMapping[] = [];
  private readonly destructiveActions: Set<string>;

  constructor(mappings: ActionMapping[] = [], options: ActionMapperOptions = {}) {
    this.destructiveActions = new Set(options.destructiveActions ?? DEFAULT_DESTRUCTIVE_ACTIONS);
    this.setMappings(mappings);
  }

  setMappings(mappings: readonly ActionMapping[]): void {
    this.mappings = mappings.map((m) => ({ ...m }));
  }

  getMappings(): ActionMapping[] {
    return this.mappings.map((m) => ({ ...m }));
  }

  addMapping(mapping: ActionMapping): void {
    const index = this.mappings.findIndex((m) => m.id === mapping.id);
    if (index >= 0) this.mappings[index] = { ...mapping };
    else this.mappings.push({ ...mapping });
  }

  removeMapping(id: string): boolean {
    const before = this.mappings.length;
    this.mappings = this.mappings.filter((m) => m.id !== id);
    return this.mappings.length !== before;
  }

  setEnabled(id: string, enabled: boolean): boolean {
    const mapping = this.mappings.find((m) => m.id === id);
    if (!mapping) return false;
    mapping.enabled = enabled;
    return true;
  }

  /**
   * Resolves an input to an action. A mapping scoped to the current experience
   * takes priority over a global ("*") mapping. Ambiguous enabled bindings in
   * the winning scope resolve to null.
   */
  resolve(modality: Modality, gestureId: string, experienceScope: string): ResolvedAction | null {
    const candidates = this.mappings.filter(
      (m) =>
        m.enabled &&
        m.modality === modality &&
        m.gestureId === gestureId &&
        (m.experienceScope === experienceScope || m.experienceScope === GLOBAL_SCOPE),
    );
    if (candidates.length === 0) return null;
    const scoped = candidates.filter((m) => m.experienceScope === experienceScope);
    const pool = scoped.length > 0 ? scoped : candidates;
    if (pool.length > 1) return null;
    return toResolved(pool[0]);
  }

  resolveEvent(event: InteractionEvent, experienceScope: string): ResolvedAction | null {
    if (!event.gestureId) return null;
    return this.resolve(event.source, event.gestureId, experienceScope);
  }

  /** Reports ambiguous bindings and duplicate destructive actions among enabled mappings. */
  validate(mappings: readonly ActionMapping[] = this.mappings): MappingConflict[] {
    const conflicts: MappingConflict[] = [];
    const enabled = mappings.filter((m) => m.enabled);

    const bindingGroups = new Map<string, ActionMapping[]>();
    for (const m of enabled) {
      const key = `${m.modality}|${m.gestureId}|${m.experienceScope}`;
      const group = bindingGroups.get(key);
      if (group) group.push(m);
      else bindingGroups.set(key, [m]);
    }
    for (const group of bindingGroups.values()) {
      if (group.length < 2) continue;
      conflicts.push({
        kind: "duplicate-binding",
        scope: group[0].experienceScope,
        modality: group[0].modality,
        gestureId: group[0].gestureId,
        mappingIds: group.map((m) => m.id),
      });
    }

    const destructiveGroups = new Map<string, ActionMapping[]>();
    for (const m of enabled) {
      if (!this.destructiveActions.has(m.actionId)) continue;
      const key = `${m.experienceScope}|${m.actionId}`;
      const group = destructiveGroups.get(key);
      if (group) group.push(m);
      else destructiveGroups.set(key, [m]);
    }
    for (const group of destructiveGroups.values()) {
      if (group.length < 2) continue;
      conflicts.push({
        kind: "destructive-action",
        scope: group[0].experienceScope,
        actionId: group[0].actionId,
        mappingIds: group.map((m) => m.id),
      });
    }

    return conflicts;
  }
}
