/** Action ids that Gesture Studio mappings can bind to. Each id is handled by an experience. */
export interface ActionOption {
  id: string;
  label: string;
}

export const ACTION_CATALOG: readonly ActionOption[] = [
  { id: "canvas.clear", label: "Air Canvas · clear canvas" },
  { id: "canvas.undo", label: "Air Canvas · undo" },
  { id: "canvas.redo", label: "Air Canvas · redo" },
  { id: "canvas.export", label: "Air Canvas · export PNG" },
  { id: "studio.reset", label: "3D Studio · reset object" },
  { id: "playground.pause", label: "Motion Playground · pause / resume" },
  { id: "playground.nextTarget", label: "Motion Playground · next shape" },
];

export function actionLabel(actionId: string): string {
  return ACTION_CATALOG.find((action) => action.id === actionId)?.label ?? actionId;
}

/** Experience scopes offered in the mapping table. "*" applies to every experience. */
export const MAPPING_SCOPES: Array<{ id: string; label: string }> = [
  { id: "*", label: "All experiences" },
  { id: "workspace", label: "Motion Workspace" },
  { id: "air-canvas", label: "Air Canvas" },
  { id: "studio-3d", label: "3D Studio" },
  { id: "playground", label: "Motion Playground" },
  { id: "gesture-studio", label: "Gesture Studio" },
];
