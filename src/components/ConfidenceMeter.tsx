import type { GestureLifecycle } from "../gesture/types";

export interface ConfidenceMeterProps {
  /** 0..1 */
  score: number;
  enter: number;
  exit: number;
  state: GestureLifecycle;
}

export function ConfidenceMeter({ score, enter, exit, state }: ConfidenceMeterProps) {
  const clamped = Math.max(0, Math.min(1, score));
  return (
    <div className="confidence-meter">
      <div
        className="confidence-meter__track"
        role="meter"
        aria-label="Gesture confidence"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={Number(clamped.toFixed(2))}
      >
        <div
          className="confidence-meter__fill"
          data-state={state}
          style={{ transform: `scaleX(${clamped})` }}
        />
        <div
          className="confidence-meter__tick confidence-meter__tick--exit"
          style={{ left: `${exit * 100}%` }}
          title={`Exit ${exit}`}
        />
        <div
          className="confidence-meter__tick"
          style={{ left: `${enter * 100}%` }}
          title={`Enter ${enter}`}
        />
      </div>
      <div className="confidence-meter__legend">
        <span>exit {exit.toFixed(2)}</span>
        <span>enter {enter.toFixed(2)}</span>
      </div>
    </div>
  );
}
