import { cx } from "./cx";

export type TallyStatus = "off" | "initializing" | "live" | "low_confidence" | "error";

const DEFAULT_LABELS: Record<TallyStatus, string> = {
  off: "CAM OFF",
  initializing: "INITIALIZING",
  live: "CAM LIVE",
  low_confidence: "LOW CONFIDENCE",
  error: "CAMERA ERROR",
};

export interface TallyIndicatorProps {
  status: TallyStatus;
  label?: string;
}

/** Single unmistakable camera / tracking state indicator. Never color alone. */
export function TallyIndicator({ status, label }: TallyIndicatorProps) {
  return (
    <span className={cx("tally", `tally--${status}`)} role="status" aria-live="polite">
      <span className="tally__dot" aria-hidden="true" />
      {label ?? DEFAULT_LABELS[status]}
    </span>
  );
}
