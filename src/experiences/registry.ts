import type { ExperienceDefinition } from "./types";

const definitions: ExperienceDefinition[] = [
  {
    id: "workspace",
    title: "Motion Workspace",
    subtitle: "Live camera stage with optical skeleton overlay, active gesture readout, and telemetry.",
    category: "core",
    requiredModalities: ["hand"],
    requiresCamera: false,
    requiresWebGL: false,
    subscribedEvents: [
      "GESTURE_STARTED",
      "GESTURE_COMPLETED",
      "GESTURE_CANCELLED",
      "HAND_DETECTED",
      "HAND_LOST",
    ],
    defaultMappings: [],
    load: () => import("./workspace/Workspace"),
  },
  {
    id: "developer",
    title: "Developer Playground",
    subtitle: "Landmark inspector, hysteresis state table, and filterable interaction event log.",
    category: "diagnostics",
    requiredModalities: ["hand"],
    requiresCamera: false,
    requiresWebGL: false,
    subscribedEvents: [
      "GESTURE_STARTED",
      "GESTURE_COMPLETED",
      "GESTURE_CANCELLED",
      "HAND_DETECTED",
      "HAND_LOST",
    ],
    defaultMappings: [],
    load: () => import("./developer/Developer"),
  },
];

/** Typed, lazy-loaded experience index (ADR-006). */
export const ExperienceRegistry = {
  list(): ExperienceDefinition[] {
    return [...definitions];
  },
  get(id: string): ExperienceDefinition | undefined {
    return definitions.find((d) => d.id === id);
  },
};
