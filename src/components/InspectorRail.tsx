import type { ReactNode } from "react";
import { useEffect } from "react";
import { cx } from "./cx";

export interface InspectorRailProps {
  open: boolean;
  title: string;
  onToggle: () => void;
  children: ReactNode;
}

export function InspectorRail({ open, title, onToggle, children }: InspectorRailProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && window.matchMedia("(max-width: 1023px)").matches) {
        onToggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onToggle]);

  return (
    <aside className={cx("inspector", !open && "inspector--collapsed")} aria-label={`${title} inspector`}>
      {open ? (
        <>
          <div className="inspector__head">
            <span className="inspector__title">{title}</span>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={onToggle}
              aria-label="Collapse inspector"
            >
              ›
            </button>
          </div>
          <div className="inspector__body">{children}</div>
        </>
      ) : (
        <button
          type="button"
          className="inspector__collapsed-btn"
          onClick={onToggle}
          aria-label="Expand inspector"
        >
          INSPECTOR
        </button>
      )}
    </aside>
  );
}
