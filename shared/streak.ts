import type { StudyStreak } from "./contracts";
import { addCalendarDays, FIRST_STUDY_DATE } from "./studyTime";

// A study day keeps the streak going once it reaches 30 minutes.
export const STREAK_MIN_SECONDS = 30 * 60;
export const STREAK_WEEK_LENGTH = 7;

// The streak runs through today once today has 30 minutes. Until then it runs
// through yesterday: today can still keep it alive, so it is not broken yet.
export function computeStreak(
  dailySeconds: ReadonlyMap<string, number>,
  today: string,
): StudyStreak {
  const counts = (date: string) =>
    (dailySeconds.get(date) ?? 0) >= STREAK_MIN_SECONDS;

  const todayDone = counts(today);
  let days = 0;
  for (
    let date = todayDone ? today : addCalendarDays(today, -1);
    date >= FIRST_STUDY_DATE && counts(date);
    date = addCalendarDays(date, -1)
  ) {
    days += 1;
  }

  let best = 0;
  let run = 0;
  for (let date = FIRST_STUDY_DATE; date <= today; date = addCalendarDays(date, 1)) {
    run = counts(date) ? run + 1 : 0;
    best = Math.max(best, run);
  }

  const week = Array.from({ length: STREAK_WEEK_LENGTH }, (_, index) => {
    const date = addCalendarDays(today, index - (STREAK_WEEK_LENGTH - 1));
    return { date, done: counts(date) };
  });

  return { days, todayDone, best, week };
}

// The same streak once today's live total reaches 30 minutes, so the flame
// lights the moment it happens instead of on the next refresh.
export function withLiveToday(
  streak: StudyStreak,
  todaySeconds: number,
): StudyStreak {
  if (streak.todayDone || todaySeconds < STREAK_MIN_SECONDS) return streak;

  const days = streak.days + 1;
  return {
    days,
    todayDone: true,
    best: Math.max(streak.best, days),
    week: streak.week.map((day, index) =>
      index === streak.week.length - 1 ? { ...day, done: true } : day,
    ),
  };
}
