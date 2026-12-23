export interface ModalityToggleProps {
  modality: "hand" | "face" | "pose";
  active: boolean;
  loading?: boolean;
  disabled?: boolean;
  onToggle?: (modality: "hand" | "face" | "pose") => void;
}

const LABELS: Record<ModalityToggleProps["modality"], string> = {
  hand: "Hand",
  face: "Face",
  pose: "Pose",
};

export function ModalityToggle({ modality, active, loading, disabled, onToggle }: ModalityToggleProps) {
  return (
    <button
      type="button"
      className="modality-toggle"
      aria-pressed={active}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={() => onToggle?.(modality)}
    >
      <span aria-hidden="true">{active ? "●" : "○"}</span>
      {LABELS[modality]}
      {loading ? " …" : ""}
    </button>
  );
}
