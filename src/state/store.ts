import { create } from "zustand";
import type { GestureLifecycle, Handedness, HandPoseId, PoseScores } from "../gesture/types";
import type { InteractionEventType } from "../interaction/events";
import type { Delegate } from "../vision/types";

export type ViewId = "landing" | "workspace" | "developer" | "settings";
export type CameraStatus = "idle" | "requesting" | "initializing" | "live" | "error";
export type EventLogKind = "gesture" | "tracking" | "system";

export interface HandHud {
  handedness: Handedness;
  state: GestureLifecycle;
  gestureId: HandPoseId | null;
  score: number;
  scores: PoseScores;
}

export interface ActiveGestureHud {
  gestureId: HandPoseId;
  score: number;
  state: "candidate" | "active";
  handedness: Handedness;
}

export interface EventLogEntry {
  id: string;
  timestamp: number;
  type: InteractionEventType;
  kind: EventLogKind;
  summary: string;
}

export interface TelemetrySnapshot {
  inferFps: number;
  renderFps: number;
  latencyMs: number;
  inferMs: number;
  droppedFrames: number;
}

export interface HudSnapshot {
  handsTracked: number;
  activeGesture: ActiveGestureHud | null;
  handHud: HandHud[];
}

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

const MAX_EVENT_LOG = 200;

interface UiState {
  view: ViewId;
  cameraStatus: CameraStatus;
  cameraError: string | null;
  noCameraMode: boolean;
  delegate: Delegate | null;
  modelLoadMs: number | null;

  // Telemetry (updated ≤ 4 Hz)
  inferFps: number;
  renderFps: number;
  latencyMs: number;
  inferMs: number;
  droppedFrames: number;

  // HUD (updated ≤ 10 Hz)
  handsTracked: number;
  activeGesture: ActiveGestureHud | null;
  handHud: HandHud[];

  eventLog: EventLogEntry[];
  cameraDevices: CameraDeviceInfo[];
  selectedDeviceId: string;

  // Settings
  mirror: boolean;
  previewVisible: boolean;
  skeletonVisible: boolean;
  smoothingMinCutoff: number;
  smoothingBeta: number;
  reducedMotion: boolean;
  inspectorOpen: boolean;

  setView: (view: ViewId) => void;
  setCameraState: (status: CameraStatus, error: string | null) => void;
  setNoCameraMode: (enabled: boolean) => void;
  setModelInfo: (delegate: Delegate, loadMs: number) => void;
  setHud: (snapshot: HudSnapshot) => void;
  setTelemetry: (snapshot: TelemetrySnapshot) => void;
  setDevices: (devices: CameraDeviceInfo[]) => void;
  setSelectedDevice: (deviceId: string) => void;
  setMirror: (mirror: boolean) => void;
  setPreviewVisible: (visible: boolean) => void;
  setSkeletonVisible: (visible: boolean) => void;
  setSmoothing: (patch: { minCutoff?: number; beta?: number }) => void;
  setReducedMotion: (enabled: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  pushEventLog: (entry: EventLogEntry) => void;
  clearEventLog: () => void;
  clearTrackingHud: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  view: "landing",
  cameraStatus: "idle",
  cameraError: null,
  noCameraMode: false,
  delegate: null,
  modelLoadMs: null,

  inferFps: 0,
  renderFps: 0,
  latencyMs: 0,
  inferMs: 0,
  droppedFrames: 0,

  handsTracked: 0,
  activeGesture: null,
  handHud: [],

  eventLog: [],
  cameraDevices: [],
  selectedDeviceId: "",

  mirror: true,
  previewVisible: true,
  skeletonVisible: true,
  smoothingMinCutoff: 1.2,
  smoothingBeta: 0.03,
  reducedMotion: false,
  inspectorOpen: true,

  setView: (view) => set({ view }),
  setCameraState: (cameraStatus, cameraError) => set({ cameraStatus, cameraError }),
  setNoCameraMode: (noCameraMode) => set({ noCameraMode }),
  setModelInfo: (delegate, modelLoadMs) => set({ delegate, modelLoadMs }),
  setHud: (snapshot) => set(snapshot),
  setTelemetry: (snapshot) => set(snapshot),
  setDevices: (cameraDevices) => set({ cameraDevices }),
  setSelectedDevice: (selectedDeviceId) => set({ selectedDeviceId }),
  setMirror: (mirror) => set({ mirror }),
  setPreviewVisible: (previewVisible) => set({ previewVisible }),
  setSkeletonVisible: (skeletonVisible) => set({ skeletonVisible }),
  setSmoothing: (patch) =>
    set((state) => ({
      smoothingMinCutoff: patch.minCutoff ?? state.smoothingMinCutoff,
      smoothingBeta: patch.beta ?? state.smoothingBeta,
    })),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  pushEventLog: (entry) =>
    set((state) => {
      const next = [...state.eventLog, entry];
      if (next.length > MAX_EVENT_LOG) next.splice(0, next.length - MAX_EVENT_LOG);
      return { eventLog: next };
    }),
  clearEventLog: () => set({ eventLog: [] }),
  clearTrackingHud: () =>
    set({
      handsTracked: 0,
      activeGesture: null,
      handHud: [],
      inferFps: 0,
      renderFps: 0,
      latencyMs: 0,
      inferMs: 0,
    }),
}));
