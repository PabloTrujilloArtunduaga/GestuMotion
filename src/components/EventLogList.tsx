import type { EventLogEntry, EventLogKind } from "../state/store";

export type EventLogFilter = "all" | EventLogKind;

export interface EventLogListProps {
  events: EventLogEntry[];
  filter?: EventLogFilter;
  paused?: boolean;
}

function formatTime(timestampMs: number): string {
  return `${(timestampMs / 1000).toFixed(2)}s`;
}

/** Capped, monospace event stream (newest first). High-frequency coordinates never enter this list. */
export function EventLogList({ events, filter = "all", paused = false }: EventLogListProps) {
  const filtered = filter === "all" ? events : events.filter((e) => e.kind === filter);
  if (filtered.length === 0) {
    return (
      <p className="dev-empty">
        {paused ? "Event log paused." : "No events yet. Enable the camera and show a hand to see events."}
      </p>
    );
  }
  return (
    <ol className="event-log" aria-label="Interaction event log">
      {[...filtered].reverse().map((event) => (
        <li key={event.id} className="event-log__row">
          <span className="event-log__time">{formatTime(event.timestamp)}</span>
          <span className="event-log__type" data-kind={event.kind}>
            {event.type}
          </span>
          <span className="event-log__detail">{event.summary}</span>
        </li>
      ))}
    </ol>
  );
}
