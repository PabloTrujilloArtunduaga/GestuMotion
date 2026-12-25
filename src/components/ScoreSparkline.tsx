import { GESTURE_LABELS } from "../gesture/types";
import type { SparkPoint } from "../state/store";

export interface ScoreSparklineProps {
  points: SparkPoint[];
  enter: number;
  exit: number;
}

const W = 200;
const H = 56;
const PAD = 4;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Latest ~8 s of the HUD focus score with enter/exit threshold lines. */
export function ScoreSparkline({ points, enter, exit }: ScoreSparklineProps) {
  const recent = points.slice(-80);
  const y = (score: number) => PAD + (1 - clamp01(score)) * (H - PAD * 2);
  const x = (index: number) =>
    recent.length <= 1 ? W - 2 : 2 + (index / (recent.length - 1)) * (W - 4);
  const last = recent[recent.length - 1];
  const latest = last?.score ?? 0;
  const coords = recent.map((point, index) => `${x(index).toFixed(1)},${y(point.score).toFixed(1)}`);
  const stroke =
    last?.state === "active" ? "var(--gm-accent-signal)" : "var(--gm-accent-lock)";

  return (
    <div className="sparkline">
      <div className="sparkline__head">
        <span className="sparkline__label">
          Score history · {last?.gestureId ? GESTURE_LABELS[last.gestureId] : "—"}
        </span>
        <span>{latest.toFixed(2)}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Gesture score history, latest ${latest.toFixed(2)}`}
      >
        <line
          x1={0}
          x2={W}
          y1={y(enter)}
          y2={y(enter)}
          stroke="var(--gm-accent-warn)"
          strokeOpacity="0.55"
          strokeDasharray="2 3"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1={0}
          x2={W}
          y1={y(exit)}
          y2={y(exit)}
          stroke="var(--gm-ink-muted)"
          strokeOpacity="0.5"
          strokeDasharray="2 3"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        {recent.length > 1 ? (
          <polyline
            points={coords.join(" ")}
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {last ? <circle cx={x(recent.length - 1)} cy={y(last.score)} r="2.5" fill={stroke} /> : null}
      </svg>
      <div className="sparkline__legend">
        <span>enter {enter.toFixed(2)}</span>
        <span>exit {exit.toFixed(2)}</span>
      </div>
    </div>
  );
}
