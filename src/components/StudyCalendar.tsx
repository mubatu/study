import { FormEvent, useEffect, useState } from "react";
import type {
  DailyNote,
  DailyTotal,
  StudyDayAdjustment,
  StudySessionSpan,
} from "../../shared/contracts";
import { MAX_DAILY_NOTE_LENGTH } from "../../shared/dailyNotes";
import { ChevronLeft, ChevronRight } from "./Icons";
import { FIRST_STUDY_MONTH, getCalendarCells, WEEKDAYS } from "../lib/calendar";
import {
  formatDuration,
  formatLongDate,
  formatMonth,
  formatTimeOfDay,
  moveMonth,
} from "../lib/format";

interface StudyCalendarProps {
  month: string;
  days: DailyTotal[];
  sessions: StudySessionSpan[];
  adjustments: StudyDayAdjustment[];
  notes: DailyNote[];
  selectedDate: string;
  currentDate: string;
  loading: boolean;
  notePending: boolean;
  noteError: string | null;
  onMonthChange: (month: string) => void;
  onSelectDate: (date: string) => void;
  onSaveNote: (date: string, text: string) => Promise<void>;
}

export function StudyCalendar({
  month,
  days,
  sessions,
  adjustments,
  notes,
  selectedDate,
  currentDate,
  loading,
  notePending,
  noteError,
  onMonthChange,
  onSelectDate,
  onSaveNote,
}: StudyCalendarProps) {
  const totals = new Map(days.map((day) => [day.date, day]));
  const notesByDate = new Map(notes.map((note) => [note.date, note.text]));
  const selected = totals.get(selectedDate) ?? {
    date: selectedDate,
    totalSeconds: 0,
    sessionCount: 0,
  };
  const selectedSessions = sessions.filter(
    (session) => session.date === selectedDate,
  );
  const selectedAdjustment = adjustments.find(
    (adjustment) => adjustment.date === selectedDate,
  );
  const selectedNote = notesByDate.get(selectedDate) ?? "";
  const [noteDraft, setNoteDraft] = useState(selectedNote);
  const noteLength = Array.from(noteDraft).length;
  const noteChanged = noteDraft !== selectedNote;
  // Notes can be written for today and earlier days, never ahead of time.
  const noteLocked = selectedDate > currentDate;

  useEffect(() => {
    setNoteDraft(selectedNote);
  }, [selectedDate, selectedNote]);

  function handleNoteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!noteChanged || notePending || noteLocked) return;
    void onSaveNote(selectedDate, noteDraft);
  }

  return (
    <section className="history" aria-labelledby="history-title">
      <div className="history-heading">
        <div>
          <p className="section-label">Study history</p>
          <h2 id="history-title">{formatMonth(month)}</h2>
        </div>
        <div className="month-controls">
          <button
            className="icon-button"
            type="button"
            aria-label="Previous month"
            disabled={month <= FIRST_STUDY_MONTH}
            onClick={() => onMonthChange(moveMonth(month, -1))}
          >
            <ChevronLeft />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label="Next month"
            onClick={() => onMonthChange(moveMonth(month, 1))}
          >
            <ChevronRight />
          </button>
        </div>
      </div>

      <div className={`calendar ${loading ? "calendar--loading" : ""}`}>
        <div className="calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((weekday) => (
            <span key={weekday}>{weekday}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {getCalendarCells(month).map((day, index) => {
            if (day === null) {
              return <span className="calendar-spacer" key={`spacer-${index}`} />;
            }

            const date = `${month}-${day.toString().padStart(2, "0")}`;
            const total = totals.get(date);
            const hasNote = notesByDate.has(date);
            const isSelected = date === selectedDate;
            const isToday = date === currentDate;

            return (
              <button
                className={[
                  "calendar-day",
                  isSelected ? "calendar-day--selected" : "",
                  isToday ? "calendar-day--today" : "",
                  total?.totalSeconds ? "calendar-day--studied" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                type="button"
                key={date}
                aria-pressed={isSelected}
                aria-label={`${formatLongDate(date)}, ${
                  total ? formatDuration(total.totalSeconds) : "no study time"
                }${hasNote ? ", note added" : ""}`}
                onClick={() => onSelectDate(date)}
              >
                {hasNote ? (
                  <span className="calendar-note-dot" aria-hidden="true" />
                ) : null}
                <span className="calendar-date">{day}</span>
                <span className="calendar-total">
                  {total?.totalSeconds ? formatDuration(total.totalSeconds) : ""}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="day-details">
        <div className="day-summary" aria-live="polite">
          <div>
            <p>{formatLongDate(selectedDate)}</p>
            <span>
              {selected.sessionCount === 0
                ? "No study sessions"
                : `${selected.sessionCount} ${
                    selected.sessionCount === 1 ? "session" : "sessions"
                  }`}
            </span>
          </div>
          <strong>{formatDuration(selected.totalSeconds)}</strong>
        </div>

        {selectedSessions.length > 0 || selectedAdjustment ? (
          <ol
            className="day-sessions"
            aria-label={`Study sessions on ${formatLongDate(selectedDate)}`}
          >
            {selectedSessions.map((session) => (
              <li key={session.startedAt}>
                <span className="day-session-time">
                  {formatTimeOfDay(session.startedAt)} –{" "}
                  {session.inProgress ? "now" : formatTimeOfDay(session.endedAt)}
                  {session.breakCount > 0 ? (
                    <small className="day-session-breaks">
                      {" · "}
                      {session.breakCount === 1
                        ? "1 break"
                        : `${session.breakCount} breaks`}
                    </small>
                  ) : null}
                </span>
                <span className="day-session-length">
                  {session.inProgress
                    ? "In progress"
                    : session.paused
                      ? "Paused"
                      : session.studiedSeconds < 30
                        ? "<1m"
                        : formatDuration(session.studiedSeconds)}
                </span>
              </li>
            ))}
            {selectedAdjustment ? (
              <li className="day-session--adjustment">
                <span className="day-session-time">Manual adjustment</span>
                <span className="day-session-length">
                  {selectedAdjustment.deltaSeconds > 0 ? "+" : "−"}
                  {formatDuration(Math.abs(selectedAdjustment.deltaSeconds))}
                </span>
              </li>
            ) : null}
          </ol>
        ) : null}

        <form className="day-note" onSubmit={handleNoteSubmit}>
          <div className="day-note-heading">
            <label htmlFor="daily-note">Daily note</label>
            <span>
              {noteLength}/{MAX_DAILY_NOTE_LENGTH}
            </span>
          </div>
          <textarea
            id="daily-note"
            value={noteDraft}
            rows={3}
            maxLength={MAX_DAILY_NOTE_LENGTH}
            disabled={notePending || noteLocked}
            placeholder={
              noteLocked
                ? "You can add a note once this day arrives."
                : "What did you focus on?"
            }
            onChange={(event) => setNoteDraft(event.target.value)}
          />
          <div className="day-note-actions">
            {noteError ? (
              <p role="alert">{noteError}</p>
            ) : (
              <span>Shared with this profile</span>
            )}
            <button
              type="submit"
              disabled={!noteChanged || notePending || noteLocked}
            >
              {notePending
                ? "Saving..."
                : !noteChanged && selectedNote
                  ? "Saved"
                  : !noteDraft.trim() && selectedNote
                    ? "Remove note"
                    : "Save note"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
