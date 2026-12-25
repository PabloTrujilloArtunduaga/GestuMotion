import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { AccessibilityLayer } from "../accessibility/AccessibilityLayer";
import { Button } from "../components/Button";
import { StageOverlay } from "../components/StageOverlay";
import { TallyIndicator } from "../components/TallyIndicator";
import type { TallyStatus } from "../components/TallyIndicator";
import { TelemetryBar } from "../components/TelemetryBar";
import Gallery from "../experiences/gallery/Gallery";
import { ExperienceRegistry } from "../experiences/registry";
import Settings from "../experiences/settings/Settings";
import { RuntimeContext, useRuntime } from "../state/runtimeContext";
import { useUiStore } from "../state/store";
import type { CameraStatus, ViewId } from "../state/store";
import { localStore } from "../storage/localStore";
import { savePreferences } from "../storage/prefs";
import type { Preferences } from "../storage/types";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { ExperienceErrorBoundary } from "./ExperienceErrorBoundary";
import { Landing } from "./Landing";
import { syncOfflineCache } from "../offline/offlineCache";
import { TrackingRuntime } from "./trackingRuntime";

const NAV_ITEMS: Array<{ id: ViewId; label: string }> = [
  { id: "workspace", label: "Workspace" },
  { id: "gallery", label: "Experiences" },
  { id: "developer", label: "Developer" },
  { id: "settings", label: "Settings" },
];

function tallyStatusFor(cameraStatus: CameraStatus, handsTracked: number): TallyStatus {
  if (cameraStatus === "idle") return "off";
  if (cameraStatus === "requesting" || cameraStatus === "initializing") return "initializing";
  if (cameraStatus === "error") return "error";
  return handsTracked > 0 ? "live" : "low_confidence";
}

function TelemetryFooter() {
  const inferFps = useUiStore((s) => s.inferFps);
  const renderFps = useUiStore((s) => s.renderFps);
  const latencyMs = useUiStore((s) => s.latencyMs);
  const droppedFrames = useUiStore((s) => s.droppedFrames);
  const delegate = useUiStore((s) => s.delegate);
  const mirror = useUiStore((s) => s.mirror);
  const quality = useUiStore((s) => s.qualityLevel);
  return (
    <TelemetryBar
      inferFps={inferFps}
      renderFps={renderFps}
      latencyMs={latencyMs}
      droppedFrames={droppedFrames}
      delegate={delegate}
      mirror={mirror}
      quality={quality}
    />
  );
}

function ViewLoading() {
  return (
    <div className="view workspace">
      <div className="stage">
        <StageOverlay kind="loading" eyebrow="EXPERIENCE" title="Loading module" loading />
      </div>
    </div>
  );
}

function AppShell() {
  const runtime = useRuntime();
  const view = useUiStore((s) => s.view);
  const setView = useUiStore((s) => s.setView);
  const cameraStatus = useUiStore((s) => s.cameraStatus);
  const handsTracked = useUiStore((s) => s.handsTracked);
  const mirror = useUiStore((s) => s.mirror);
  const previewVisible = useUiStore((s) => s.previewVisible);
  const skeletonVisible = useUiStore((s) => s.skeletonVisible);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const smoothingMinCutoff = useUiStore((s) => s.smoothingMinCutoff);
  const smoothingBeta = useUiStore((s) => s.smoothingBeta);

  const experienceDef =
    view === "settings" || view === "gallery" ? undefined : ExperienceRegistry.get(view);
  const Experience = useMemo(() => (experienceDef ? lazy(experienceDef.load) : null), [experienceDef]);

  const cameraActive =
    cameraStatus === "live" || cameraStatus === "requesting" || cameraStatus === "initializing";
  const cameraButtonLabel = cameraActive
    ? "Stop Camera"
    : cameraStatus === "error"
      ? "Retry Camera"
      : "Start Camera";

  const handleCameraButton = () => {
    if (cameraActive) runtime.disableCamera();
    else void runtime.enableCamera();
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          type="button"
          className="topbar__brand"
          onClick={() => setView("landing")}
          aria-label="GestuMotion home"
        >
          <span className="topbar__mark" aria-hidden="true" />
          <span>GESTUMOTION</span>
        </button>
        <nav className="topbar__nav" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="nav-button"
              aria-current={view === item.id ? "page" : undefined}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="topbar__spacer" />
        <div className="topbar__actions">
          <TallyIndicator status={tallyStatusFor(cameraStatus, handsTracked)} />
          <Button
            variant={cameraActive ? "secondary" : "primary"}
            size="sm"
            onClick={handleCameraButton}
          >
            {cameraButtonLabel}
          </Button>
        </div>
      </header>

      <main id="main-content" className="app-main" tabIndex={-1}>
        <ExperienceErrorBoundary key={view}>
          {view === "settings" ? (
            <Settings />
          ) : view === "gallery" ? (
            <Gallery />
          ) : Experience ? (
            <Suspense fallback={<ViewLoading />}>
              <Experience
                eventBus={runtime.eventBus}
                trackingBuffer={runtime.buffer}
                settings={{
                  mirror,
                  previewVisible,
                  skeletonVisible,
                  reducedMotion,
                  smoothingMinCutoff,
                  smoothingBeta,
                }}
                onStatusChange={() => undefined}
              />
            </Suspense>
          ) : (
            <ViewLoading />
          )}
        </ExperienceErrorBoundary>
      </main>

      <TelemetryFooter />
    </div>
  );
}

function preferencesFromState(state: ReturnType<typeof useUiStore.getState>): Preferences {
  return {
    mirror: state.mirror,
    previewVisible: state.previewVisible,
    skeletonVisible: state.skeletonVisible,
    smoothingMinCutoff: state.smoothingMinCutoff,
    smoothingBeta: state.smoothingBeta,
    reducedMotion: state.reducedMotion,
    selectedDeviceId: state.selectedDeviceId,
    modalities: { face: state.modalities.face, pose: state.modalities.pose },
    accessibilityMode: state.accessibilityMode,
    dwellMs: state.dwellMs,
    headNavigation: state.headNavigation,
    offlineCache: state.offlineCache,
  };
}

export default function App() {
  const [runtime] = useState(() => new TrackingRuntime());
  const view = useUiStore((s) => s.view);
  const reducedMotion = useUiStore((s) => s.reducedMotion);
  const accessibilityMode = useUiStore((s) => s.accessibilityMode);
  const offlineCache = useUiStore((s) => s.offlineCache);

  useEffect(() => {
    let cancelled = false;
    void syncOfflineCache(offlineCache, (status, message) => {
      if (cancelled) return;
      useUiStore.getState().setOfflineCacheStatus(status, message);
    });
    return () => {
      cancelled = true;
    };
  }, [offlineCache]);

  useEffect(() => {
    runtime.mount();
    void runtime.refreshActionMappings();
    localStore.setOnModeChange((_mode, message) => {
      useUiStore.getState().setPersistenceNotice(message);
    });
    const modeMessage = localStore.getMode() === "memory" ? localStore.getModeMessage() : null;
    if (modeMessage) useUiStore.getState().setPersistenceNotice(modeMessage);
    return () => {
      localStore.setOnModeChange(undefined);
      runtime.dispose();
    };
  }, [runtime]);

  useEffect(() => {
    let timer: number | null = null;
    let previous = preferencesFromState(useUiStore.getState());
    let lastResetToken = useUiStore.getState().localDataResetToken;
    const unsubscribe = useUiStore.subscribe((state) => {
      const next = preferencesFromState(state);
      const resetChanged = state.localDataResetToken !== lastResetToken;
      lastResetToken = state.localDataResetToken;
      if (JSON.stringify(next) === JSON.stringify(previous)) return;
      previous = next;
      // After "Delete All Local Data", keep storage empty instead of saving defaults again.
      if (resetChanged) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        const result = savePreferences(next);
        if (!result.ok) useUiStore.getState().setPersistenceNotice(result.message);
      }, 250);
    });
    return () => {
      unsubscribe();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? "true" : "false";
  }, [reducedMotion]);

  useEffect(() => {
    document.documentElement.dataset.accessibilityMode = accessibilityMode ? "true" : "false";
  }, [accessibilityMode]);

  return (
    <RuntimeContext.Provider value={runtime}>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <AppErrorBoundary>{view === "landing" ? <Landing /> : <AppShell />}</AppErrorBoundary>
      <AccessibilityLayer />
    </RuntimeContext.Provider>
  );
}
