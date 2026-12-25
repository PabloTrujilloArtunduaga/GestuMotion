import { create } from "zustand";
import type {
  FaceGestureId,
  GestureId,
  GestureLifecycle,
  Handedness,
  HeadAngles,
  HeadCalibrationState,
  PoseGestureId,
} from "../gesture/types";
import { clampDwellMs } from "../accessibility/dwell";
import type { InteractionEventType } from "../interaction/events";
import { loadPreferences } from "../storage/prefs";
import { DEFAULT_PREFERENCES } from "../storage/types";
import type { Preferences } from "../storage/types";
import type { OfflineCacheState } from "../offline/offlineCache";
import type { QualityLevel } from "../vision/adaptiveQuality";
import type { Delegate, ModalityLoadStatus, OptionalModality } from "../vision/types";

const initialPreferences = loadPreferences();

export type ViewId =
  | "landing"
  | "gallery"
  | "workspace"
  | "developer"
  | "air-canvas"
  | "studio-3d"
  | "playground"
  | "accessibility"
  | "settings";
export type CameraStatus = "idle" | "requesting" | "initializing" | "live" | "error";
export type EventLogKind = "gesture" | "tracking" | "system";

/** Entity label for HUD rows: hands, two-hand, face, or body. */
export type HudEntity = Handedness | "Both" | "Face" | "Body";

/** UI-facing status for an optional modality (Face or Pose). */
export type ModalityUiStatus = "off" | "pending" | ModalityLoadStatus;

export interface HandHud {
  handedness: HudEntity;
  state: GestureLifecycle;
  gestureId: GestureId | null;
  score: number;
  scores: Record<string, number>;
}

export interface FaceHud {
  detected: boolean;
  calibrated: boolean;
  angles: HeadAngles;
  blink: number;
  mouthOpen: number;
  state: GestureLifecycle;
  gestureId: FaceGestureId | null;
  score: number;
  scores: Record<string, number>;
}

export interface PoseHud {
  detected: boolean;
  state: GestureLifecycle;
  gestureId: PoseGestureId | null;
  score: number;
  scores: Record<string, number>;
  armRaise: { left: number; right: number };
  lean: { left: number; right: number };
}

export interface ActiveGestureHud {
  gestureId: GestureId;
  score: number;
  state: "candidate" | "active";
  handedness: HudEntity;
}

/** One sample of the HUD focus score, used by the hysteresis sparkline (≤ 10 Hz). */
export interface SparkPoint {
  t: number;
  score: number;
  state: GestureLifecycle;
  gestureId: GestureId | null;
  handedness: HudEntity;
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
  facesTracked: number;
  poseTracked: boolean;
  activeGesture: ActiveGestureHud | null;
  handHud: HandHud[];
  faceHud: FaceHud | null;
  poseHud: PoseHud | null;
  gestureHistory: SparkPoint[];
  calibration: HeadCalibrationState;
}

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export interface ModalitiesState {
  face: boolean;
  pose: boolean;
}

const MAX_EVENT_LOG = 200;

export const UNCALIBRATED: HeadCalibrationState = {
  status: "uncalibrated",
  progress: 0,
  remainingMs: 0,
};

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
  facesTracked: number;
  poseTracked: boolean;
  activeGesture: ActiveGestureHud | null;
  handHud: HandHud[];
  faceHud: FaceHud | null;
  poseHud: PoseHud | null;
  gestureHistory: SparkPoint[];
  calibration: HeadCalibrationState;

  // Optional modalities (Face / Pose load lazily in the worker)
  modalities: ModalitiesState;
  modalityStatus: Record<OptionalModality, ModalityUiStatus>;
  modalityError: Record<OptionalModality, string | null>;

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
  // Accessibility Mode (WCAG 2.2 AA)
  accessibilityMode: boolean;
  dwellMs: number;
  headNavigation: boolean;
  /** Optional offline cache preference and its live status. */
  offlineCache: boolean;
  offlineCacheStatus: OfflineCacheState;
  offlineCacheMessage: string;
  inspectorOpen: boolean;
  /** Adaptive quality state derived from inference timing. */
  qualityLevel: QualityLevel;
  qualityNotice: string | null;
  /** Notice shown when local persistence falls back to memory or was reset. */
  persistenceNotice: string | null;
  /** Increments when local data is deleted so defaults are not saved again. */
  localDataResetToken: number;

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
  setAccessibilityMode: (enabled: boolean) => void;
  setDwellMs: (dwellMs: number) => void;
  setHeadNavigation: (enabled: boolean) => void;
  setOfflineCache: (enabled: boolean) => void;
  setOfflineCacheStatus: (status: OfflineCacheState, message: string) => void;
  setQuality: (level: QualityLevel, notice: string | null) => void;
  setInspectorOpen: (open: boolean) => void;
  setPersistenceNotice: (notice: string | null) => void;
  applyPreferences: (preferences: Preferences) => void;
  resetLocalState: () => void;
  setModalityEnabled: (modality: OptionalModality, enabled: boolean) => void;
  setModalityStatus: (
    modality: OptionalModality,
    status: ModalityUiStatus,
    error: string | null,
  ) => void;
  setCalibration: (calibration: HeadCalibrationState) => void;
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
  facesTracked: 0,
  poseTracked: false,
  activeGesture: null,
  handHud: [],
  faceHud: null,
  poseHud: null,
  gestureHistory: [],
  calibration: UNCALIBRATED,

  modalities: { ...initialPreferences.preferences.modalities },
  modalityStatus: { face: "off", pose: "off" },
  modalityError: { face: null, pose: null },

  eventLog: [],
  cameraDevices: [],
  selectedDeviceId: initialPreferences.preferences.selectedDeviceId,

  mirror: initialPreferences.preferences.mirror,
  previewVisible: initialPreferences.preferences.previewVisible,
  skeletonVisible: initialPreferences.preferences.skeletonVisible,
  smoothingMinCutoff: initialPreferences.preferences.smoothingMinCutoff,
  smoothingBeta: initialPreferences.preferences.smoothingBeta,
  reducedMotion: initialPreferences.preferences.reducedMotion,
  accessibilityMode: initialPreferences.preferences.accessibilityMode,
  dwellMs: initialPreferences.preferences.dwellMs,
  headNavigation: initialPreferences.preferences.headNavigation,
  offlineCache: initialPreferences.preferences.offlineCache,
  offlineCacheStatus: "off",
  offlineCacheMessage: "Offline cache is off.",
  // Narrow screens start with the inspector collapsed so it never blocks the stage.
  inspectorOpen: typeof window === "undefined" ? true : window.innerWidth >= 1024,
  qualityLevel: "standard",
  qualityNotice: null,
  persistenceNotice: initialPreferences.message,
  localDataResetToken: 0,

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
  setAccessibilityMode: (accessibilityMode) => set({ accessibilityMode }),
  setDwellMs: (dwellMs) => set({ dwellMs: clampDwellMs(dwellMs) }),
  setHeadNavigation: (headNavigation) => set({ headNavigation }),
  setOfflineCache: (offlineCache) =>
    set((state) => ({
      offlineCache,
      offlineCacheStatus: offlineCache ? "enabling" : state.offlineCacheStatus,
      offlineCacheMessage: offlineCache
        ? "Caching app files for offline use…"
        : state.offlineCacheMessage,
    })),
  setOfflineCacheStatus: (offlineCacheStatus, offlineCacheMessage) =>
    set({ offlineCacheStatus, offlineCacheMessage }),
  setQuality: (qualityLevel, qualityNotice) => set({ qualityLevel, qualityNotice }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setPersistenceNotice: (persistenceNotice) => set({ persistenceNotice }),
  applyPreferences: (preferences) =>
    set({
      mirror: preferences.mirror,
      previewVisible: preferences.previewVisible,
      skeletonVisible: preferences.skeletonVisible,
      smoothingMinCutoff: preferences.smoothingMinCutoff,
      smoothingBeta: preferences.smoothingBeta,
      reducedMotion: preferences.reducedMotion,
      selectedDeviceId: preferences.selectedDeviceId,
      modalities: { ...preferences.modalities },
      accessibilityMode: preferences.accessibilityMode,
      dwellMs: preferences.dwellMs,
      headNavigation: preferences.headNavigation,
      offlineCache: preferences.offlineCache,
    }),
  resetLocalState: () =>
    set((state) => ({
      localDataResetToken: state.localDataResetToken + 1,
      mirror: DEFAULT_PREFERENCES.mirror,
      previewVisible: DEFAULT_PREFERENCES.previewVisible,
      skeletonVisible: DEFAULT_PREFERENCES.skeletonVisible,
      smoothingMinCutoff: DEFAULT_PREFERENCES.smoothingMinCutoff,
      smoothingBeta: DEFAULT_PREFERENCES.smoothingBeta,
      reducedMotion: DEFAULT_PREFERENCES.reducedMotion,
      selectedDeviceId: DEFAULT_PREFERENCES.selectedDeviceId,
      modalities: { ...DEFAULT_PREFERENCES.modalities },
      accessibilityMode: DEFAULT_PREFERENCES.accessibilityMode,
      dwellMs: DEFAULT_PREFERENCES.dwellMs,
      headNavigation: DEFAULT_PREFERENCES.headNavigation,
      offlineCache: DEFAULT_PREFERENCES.offlineCache,
      offlineCacheStatus: "off",
      offlineCacheMessage: "Offline cache is off.",
      modalityStatus: { face: "off", pose: "off" },
      modalityError: { face: null, pose: null },
      eventLog: [],
    })),
  setModalityEnabled: (modality, enabled) =>
    set((state) => ({ modalities: { ...state.modalities, [modality]: enabled } })),
  setModalityStatus: (modality, status, error) =>
    set((state) => ({
      modalityStatus: { ...state.modalityStatus, [modality]: status },
      modalityError: { ...state.modalityError, [modality]: error },
    })),
  setCalibration: (calibration) => set({ calibration }),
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
      facesTracked: 0,
      poseTracked: false,
      activeGesture: null,
      handHud: [],
      faceHud: null,
      poseHud: null,
      gestureHistory: [],
      inferFps: 0,
      renderFps: 0,
      latencyMs: 0,
      inferMs: 0,
    }),
}));
