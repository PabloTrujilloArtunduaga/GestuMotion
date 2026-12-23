import type { ComponentType } from "react";
import type { TrackingBuffer } from "../gesture/trackingBuffer";
import type { InteractionEventBus } from "../interaction/eventBus";
import type { InteractionEventType, Modality } from "../interaction/events";

export type ExperienceStatus =
  | "registered"
  | "loading"
  | "mounted"
  | "active"
  | "paused"
  | "disposing"
  | "error";

export interface UserSettings {
  mirror: boolean;
  previewVisible: boolean;
  skeletonVisible: boolean;
  reducedMotion: boolean;
  smoothingMinCutoff: number;
  smoothingBeta: number;
}

export interface GestureActionMapping {
  modality: Modality;
  gestureId: string;
  actionId: string;
  enabled: boolean;
}

export interface ExperienceRuntimeProps {
  eventBus: InteractionEventBus;
  trackingBuffer: TrackingBuffer;
  settings: UserSettings;
  onStatusChange: (status: ExperienceStatus) => void;
}

export interface ExperienceDefinition {
  id: string;
  title: string;
  subtitle: string;
  category: "core" | "creative" | "spatial" | "accessibility" | "diagnostics" | "experimental";
  requiredModalities: Modality[];
  optionalModalities?: Modality[];
  /** False when a full pointer/keyboard mode exists. */
  requiresCamera: boolean;
  requiresWebGL: boolean;
  subscribedEvents: InteractionEventType[];
  defaultMappings: GestureActionMapping[];
  load: () => Promise<{ default: ComponentType<ExperienceRuntimeProps> }>;
}
