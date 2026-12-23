import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { Button } from "../components/Button";
import { StageOverlay } from "../components/StageOverlay";
import { TallyIndicator } from "../components/TallyIndicator";
import type { TallyStatus } from "../components/TallyIndicator";
import { TelemetryBar } from "../components/TelemetryBar";
import { ExperienceRegistry } from "../experiences/registry";
import Settings from "../experiences/settings/Settings";
import { RuntimeContext, useRuntime } from "../state/runtimeContext";
import { useUiStore } from "../state/store";
import type { CameraStatus, ViewId } from "../state/store";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { ExperienceErrorBoundary } from "./ExperienceErrorBoundary";
import { Landing } from "./Landing";
import { TrackingRuntime } from "./trackingRuntime";

const NAV_ITEMS: Array<{ id: ViewId; label: string }> = [
  { id: "workspace", label: "Workspace" },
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
  return (
    <TelemetryBar
      inferFps={inferFps}
      renderFps={renderFps}
      latencyMs={latencyMs}
      droppedFrames={droppedFrames}
      delegate={delegate}
      mirror={mirror}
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

  const experienceDef = view === "workspace" || view === "developer" ? ExperienceRegistry.get(view) : undefined;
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

      <ExperienceErrorBoundary key={view}>
        {view === "settings" ? (
          <Settings />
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

      <TelemetryFooter />
    </div>
  );
}

export default function App() {
  const [runtime] = useState(() => new TrackingRuntime());
  const view = useUiStore((s) => s.view);
  const reducedMotion = useUiStore((s) => s.reducedMotion);

  useEffect(() => {
    runtime.mount();
    return () => runtime.dispose();
  }, [runtime]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? "true" : "false";
  }, [reducedMotion]);

  return (
    <RuntimeContext.Provider value={runtime}>
      <AppErrorBoundary>{view === "landing" ? <Landing /> : <AppShell />}</AppErrorBoundary>
    </RuntimeContext.Provider>
  );
}
