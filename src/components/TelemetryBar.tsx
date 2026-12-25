import type { QualityLevel } from "../vision/adaptiveQuality";
import { QUALITY_PROFILES } from "../vision/adaptiveQuality";
import { cx } from "./cx";

export interface TelemetryBarProps {
  inferFps: number;
  renderFps: number;
  latencyMs: number;
  delegate: "GPU" | "CPU" | null;
  mirror: boolean;
  droppedFrames?: number;
  quality?: QualityLevel;
}

/** Compact telemetry strip. Updates ≤ 4 Hz; aria-live is off to avoid screen-reader spam. */
export function TelemetryBar({
  inferFps,
  renderFps,
  latencyMs,
  delegate,
  mirror,
  droppedFrames = 0,
  quality,
}: TelemetryBarProps) {
  const inferWarn = inferFps > 0 && inferFps < 12;
  const renderWarn = renderFps > 0 && renderFps < 30;
  const latencyWarn = latencyMs > 150;
  const qualityWarn = quality === "reduced" || quality === "minimal";
  return (
    <footer className="telemetry" aria-live="off" aria-label="Performance telemetry">
      <span className="telemetry__item">
        <span className="telemetry__label">INF</span>
        <span className={cx("telemetry__value", inferWarn && "telemetry__value--warn")}>
          {inferFps} fps
        </span>
      </span>
      <span className="telemetry__item">
        <span className="telemetry__label">RND</span>
        <span className={cx("telemetry__value", renderWarn && "telemetry__value--warn")}>
          {renderFps} fps
        </span>
      </span>
      <span className="telemetry__item">
        <span className="telemetry__label">LAT</span>
        <span className={cx("telemetry__value", latencyWarn && "telemetry__value--warn")}>
          {latencyMs} ms
        </span>
      </span>
      <span className="telemetry__item">
        <span className="telemetry__label">DROP</span>
        <span className="telemetry__value">{droppedFrames}</span>
      </span>
      <span className="telemetry__item">
        <span className="telemetry__label">DLG</span>
        <span className="telemetry__value">{delegate ?? "—"}</span>
      </span>
      {quality ? (
        <span className="telemetry__item">
          <span className="telemetry__label">QLT</span>
          <span className={cx("telemetry__value", qualityWarn && "telemetry__value--warn")}>
            {QUALITY_PROFILES[quality].label}
          </span>
        </span>
      ) : null}
      <span className="telemetry__spacer" />
      <span className="telemetry__item">
        <span className="telemetry__label">MIRROR</span>
        <span className="telemetry__value">{mirror ? "ON" : "OFF"}</span>
      </span>
    </footer>
  );
}
