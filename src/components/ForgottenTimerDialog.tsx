import { FormEvent, useState } from "react";
import type { StudyState } from "../../shared/contracts";
import {
  MAX_SESSION_DURATION_MS,
  studyDayKeyForInstant,
} from "../../shared/studyTime";
import {
  formatInstantDate,
  formatLongDate,
  formatTimeOfDay,
} from "../lib/format";

const MAX_MINUTES = MAX_SESSION_DURATION_MS / 60_000;

interface ForgottenTimerDialogProps {
  // When the forgotten stretch started (the last Start or Resume).
  activeSince: string;
  targetState: Extract<StudyState, "paused" | "resting">;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (studiedMinutes: number) => void;
}

// Asks how much of a stretch left running past the three-hour cap was really
// studied. The minutes count from the stretch's start, so the server puts them
// on the study day (or days) they belong to.
export function ForgottenTimerDialog({
  activeSince,
  targetState,
  pending,
  error,
  onClose,
  onConfirm,
}: ForgottenTimerDialogProps) {
  const [minutesText, setMinutesText] = useState("");
  const minutes = Number(minutesText);
  const validMinutes =
    minutesText.trim() !== "" &&
    Number.isInteger(minutes) &&
    minutes >= 0 &&
    minutes <= MAX_MINUTES;
  const startMs = new Date(activeSince).getTime();
  const cappedAt = new Date(startMs + MAX_SESSION_DURATION_MS).toISOString();
  const startDay = studyDayKeyForInstant(startMs);
  const endDay = validMinutes
    ? studyDayKeyForInstant(startMs + Math.max(0, minutes * 60_000 - 1))
    : startDay;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (validMinutes && !pending) onConfirm(minutes);
  }

  function close() {
    if (!pending) onClose();
  }

  return (
    <div className="adjustment-backdrop" onClick={close}>
      <section
        className="adjustment-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="forgotten-timer-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
      >
        <div className="adjustment-handle" aria-hidden="true" />
        <div className="adjustment-heading">
          <div>
            <p className="section-label">Timer left running</p>
            <h2 id="forgotten-timer-title">How long did you study?</h2>
          </div>
          <button
            className="adjustment-close"
            type="button"
            aria-label="Keep the timer running"
            disabled={pending}
            onClick={close}
          >
            ×
          </button>
        </div>

        <p className="adjustment-description">
          This timer has been running since {formatTimeOfDay(activeSince)} on{" "}
          {formatInstantDate(activeSince)} and stopped counting at{" "}
          {formatTimeOfDay(cappedAt)}, after 3 hours. How many minutes of that
          did you actually study?
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="forgotten-timer-minutes">Minutes studied</label>
          <input
            id="forgotten-timer-minutes"
            type="number"
            inputMode="numeric"
            min="0"
            max={MAX_MINUTES}
            step="1"
            value={minutesText}
            disabled={pending}
            placeholder={`0 to ${MAX_MINUTES}`}
            autoFocus
            onChange={(event) => setMinutesText(event.target.value)}
          />
          <p className="forgotten-timer-hint" aria-live="polite">
            {!validMinutes
              ? `Enter a whole number from 0 to ${MAX_MINUTES}.`
              : minutes === 0
                ? "No time will be added."
                : startDay === endDay
                  ? `Counts toward ${formatLongDate(startDay)}.`
                  : `Split between ${formatLongDate(startDay)} and ${formatLongDate(endDay)}.`}
          </p>

          {error ? (
            <p className="adjustment-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="adjustment-actions">
            <button
              className="forgotten-timer-cancel"
              type="button"
              disabled={pending}
              onClick={close}
            >
              Cancel
            </button>
            <button
              className="adjustment-add"
              type="submit"
              disabled={!validMinutes || pending}
            >
              {pending
                ? "Saving..."
                : targetState === "paused"
                  ? "Save and pause"
                  : "Save and stop"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
