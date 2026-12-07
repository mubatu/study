export const STUDY_TIME_ZONE = "Europe/Istanbul";
export const STUDY_DAY_START_HOUR = 6;
// The first study day the app has data for.
export const FIRST_STUDY_DATE = "2026-06-01";
export const MAX_SESSION_DURATION_SECONDS = 3 * 60 * 60;
export const MAX_SESSION_DURATION_MS = MAX_SESSION_DURATION_SECONDS * 1000;

const dateTimeFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: STUDY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface SessionInterval {
  id: string;
  // The Start-to-Stop session this stretch belongs to; defaults to id.
  runId?: string;
  startMs: number;
  endMs: number;
}

export interface AggregatedDay {
  date: string;
  totalSeconds: number;
  sessionCount: number;
}

export function cappedSessionEndMs(startMs: number, endMs: number): number {
  return Math.min(endMs, startMs + MAX_SESSION_DURATION_MS);
}

// An open stretch stops counting three hours after it started. Past that point
// it is a timer someone forgot to stop, not someone studying.
export function isStretchCounting(startMs: number, nowMs: number): boolean {
  return nowMs < startMs + MAX_SESSION_DURATION_MS;
}

function getZonedParts(timestampMs: number): DateParts {
  const values: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};

  for (const part of dateTimeFormatter.formatToParts(new Date(timestampMs))) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year.toString().padStart(4, "0")}-${month
    .toString()
    .padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

export function addCalendarDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + days));

  return formatDateKey(
    result.getUTCFullYear(),
    result.getUTCMonth() + 1,
    result.getUTCDate(),
  );
}

export function studyDayKeyForInstant(timestampMs: number): string {
  const local = getZonedParts(timestampMs);
  const localDate = formatDateKey(local.year, local.month, local.day);

  return local.hour < STUDY_DAY_START_HOUR
    ? addCalendarDays(localDate, -1)
    : localDate;
}

function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
): number {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, 0, 0);
  let candidate = targetAsUtc;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const local = getZonedParts(candidate);
    const localAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    const correction = targetAsUtc - localAsUtc;
    candidate += correction;

    if (correction === 0) {
      break;
    }
  }

  return candidate;
}

export function studyDayBounds(dateKey: string): {
  startMs: number;
  endMs: number;
} {
  const [year, month, day] = dateKey.split("-").map(Number);
  const nextDate = addCalendarDays(dateKey, 1);
  const [nextYear, nextMonth, nextDay] = nextDate.split("-").map(Number);

  return {
    startMs: zonedDateTimeToUtc(
      year,
      month,
      day,
      STUDY_DAY_START_HOUR,
    ),
    endMs: zonedDateTimeToUtc(
      nextYear,
      nextMonth,
      nextDay,
      STUDY_DAY_START_HOUR,
    ),
  };
}

export function monthBounds(monthKey: string): {
  startMs: number;
  endMs: number;
} {
  const [year, month] = monthKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  const start = studyDayBounds(`${monthKey}-01`).startMs;
  const nextMonth = `${next.getUTCFullYear()}-${(next.getUTCMonth() + 1)
    .toString()
    .padStart(2, "0")}`;

  return {
    startMs: start,
    endMs: studyDayBounds(`${nextMonth}-01`).startMs,
  };
}

export interface StudyDaySegment {
  id: string;
  runId: string;
  date: string;
  startMs: number;
  endMs: number;
}

// Caps each session at three hours and splits it at 06:00 study-day boundaries.
export function splitSessionsByStudyDay(
  sessions: SessionInterval[],
): StudyDaySegment[] {
  const segments: StudyDaySegment[] = [];

  for (const session of sessions) {
    if (
      !Number.isFinite(session.startMs) ||
      !Number.isFinite(session.endMs) ||
      session.endMs <= session.startMs
    ) {
      continue;
    }

    let cursor = session.startMs;
    const cappedEndMs = cappedSessionEndMs(session.startMs, session.endMs);

    while (cursor < cappedEndMs) {
      const date = studyDayKeyForInstant(cursor);
      const overlapEnd = Math.min(cappedEndMs, studyDayBounds(date).endMs);
      segments.push({
        id: session.id,
        runId: session.runId ?? session.id,
        date,
        startMs: cursor,
        endMs: overlapEnd,
      });
      cursor = overlapEnd;
    }
  }

  return segments;
}

export function aggregateSessions(
  sessions: SessionInterval[],
): Map<string, AggregatedDay> {
  const raw = new Map<
    string,
    { totalMs: number; runIds: Set<string> }
  >();

  for (const segment of splitSessionsByStudyDay(sessions)) {
    const current = raw.get(segment.date) ?? {
      totalMs: 0,
      runIds: new Set<string>(),
    };

    // A session paused and resumed has several stretches but counts once.
    current.totalMs += segment.endMs - segment.startMs;
    current.runIds.add(segment.runId);
    raw.set(segment.date, current);
  }

  return new Map(
    [...raw.entries()].map(([date, value]) => [
      date,
      {
        date,
        totalSeconds: Math.round(value.totalMs / 1000),
        sessionCount: value.runIds.size,
      },
    ]),
  );
}
