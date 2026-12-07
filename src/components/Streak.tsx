import { useEffect, useRef, useState } from "react";
import type { StudyStreak } from "../../shared/contracts";
import { STREAK_MIN_SECONDS } from "../../shared/streak";

const STREAK_MIN_MINUTES = STREAK_MIN_SECONDS / 60;

interface StreakFlameProps {
  days: number;
  lit: boolean;
  size: "badge" | "hero" | "row" | "mini";
  // Plays the lighting-up burst.
  igniting?: boolean;
}

// The lit and unlit flames share one silhouette and sit on top of each other,
// so lighting up is a cross-fade rather than a swap.
export function StreakFlame({ days, lit, size, igniting = false }: StreakFlameProps) {
  return (
    <span
      className={`streak-flame streak-flame--${size}${lit ? " is-lit" : ""}${
        igniting ? " is-igniting" : ""
      }`}
      aria-hidden="true"
    >
      <img className="streak-flame-cold" src="/streak/flame-unlit.webp" alt="" />
      <img className="streak-flame-hot" src="/streak/flame-lit.webp" alt="" />
      {size === "mini" ? null : (
        <span
          className="streak-flame-count"
          data-digits={Math.min(String(days).length, 3)}
        >
          {days}
        </span>
      )}
    </span>
  );
}

function streakLabel(days: number): string {
  return days === 1 ? "1-day streak" : `${days}-day streak`;
}

interface StreakBadgeProps {
  streak: StudyStreak;
  onOpen: () => void;
}

export function StreakBadge({ streak, onOpen }: StreakBadgeProps) {
  const [igniting, setIgniting] = useState(false);
  const wasLit = useRef(streak.todayDone);

  // Celebrate only when today's 30 minutes land while the app is open, not on
  // the first load of an already lit day.
  useEffect(() => {
    if (streak.todayDone && !wasLit.current) {
      setIgniting(true);
      const timeout = window.setTimeout(() => setIgniting(false), 1400);
      wasLit.current = true;
      return () => window.clearTimeout(timeout);
    }
    wasLit.current = streak.todayDone;
  }, [streak.todayDone]);

  const state = streak.todayDone
    ? "today counts"
    : streak.days > 0
      ? "study today to keep it"
      : "no streak yet";

  return (
    <button
      className="streak-badge"
      type="button"
      aria-label={`${streakLabel(streak.days)}, ${state}`}
      onClick={onOpen}
    >
      <StreakFlame
        days={streak.days}
        lit={streak.todayDone}
        size="badge"
        igniting={igniting}
      />
      <span className="visually-hidden" aria-live="polite">
        {igniting ? `Streak lit: ${streakLabel(streak.days)}` : ""}
      </span>
    </button>
  );
}

const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  timeZone: "UTC",
});

function weekdayOf(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return weekdayFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

interface StreakSheetProps {
  streak: StudyStreak;
  todaySeconds: number;
  onClose: () => void;
}

export function StreakSheet({ streak, todaySeconds, onClose }: StreakSheetProps) {
  const todayMinutes = Math.min(
    STREAK_MIN_MINUTES,
    Math.floor(todaySeconds / 60),
  );
  const minutesLeft = STREAK_MIN_MINUTES - todayMinutes;
  const message = streak.todayDone
    ? "Today counts. Come back tomorrow to keep the flame going."
    : streak.days > 0
      ? `Study ${minutesLeft} more ${minutesLeft === 1 ? "minute" : "minutes"} today to keep your streak.`
      : `Study ${STREAK_MIN_MINUTES} minutes in a day to light your first flame.`;

  return (
    <div className="adjustment-backdrop" onClick={onClose}>
      <section
        className="adjustment-sheet streak-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="streak-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <div className="adjustment-handle" aria-hidden="true" />
        <div className="adjustment-heading">
          <div>
            <p className="section-label">Daily streak</p>
            <h2 id="streak-title">
              {streak.days > 0 ? streakLabel(streak.days) : "No streak yet"}
            </h2>
          </div>
          <button
            className="adjustment-close"
            type="button"
            aria-label="Close"
            autoFocus
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="streak-hero">
          <StreakFlame days={streak.days} lit={streak.todayDone} size="hero" />
          <p className="streak-message">{message}</p>
        </div>

        <div
          className="streak-progress"
          role="progressbar"
          aria-label="Today toward the streak"
          aria-valuemin={0}
          aria-valuemax={STREAK_MIN_MINUTES}
          aria-valuenow={todayMinutes}
        >
          <div className="streak-progress-heading">
            <span>Today</span>
            <strong>
              {streak.todayDone
                ? "Done"
                : `${todayMinutes} of ${STREAK_MIN_MINUTES} min`}
            </strong>
          </div>
          <div className="streak-progress-track">
            <span
              style={{
                width: `${(todayMinutes / STREAK_MIN_MINUTES) * 100}%`,
              }}
            />
          </div>
        </div>

        <ol className="streak-week" aria-label="Last 7 days">
          {streak.week.map((day, index) => {
            const isToday = index === streak.week.length - 1;
            return (
              <li
                key={day.date}
                className={isToday ? "is-today" : undefined}
                aria-label={`${weekdayOf(day.date)}: ${
                  day.done ? "streak day" : "no streak"
                }`}
              >
                <StreakFlame days={0} lit={day.done} size="mini" />
                <span>{isToday ? "Today" : weekdayOf(day.date)}</span>
              </li>
            );
          })}
        </ol>

        <p className="streak-best">
          Best streak{" "}
          <strong>{streak.best === 1 ? "1 day" : `${streak.best} days`}</strong>{" "}
          <span>· {STREAK_MIN_MINUTES} minutes a day keeps it going</span>
        </p>
      </section>
    </div>
  );
}
