import type { LeaderboardStreak, StudyStreak } from "../../shared/contracts";
import { computeStreak } from "../../shared/streak";
import {
  addCalendarDays,
  aggregateSessions,
  FIRST_STUDY_DATE,
  studyDayBounds,
  studyDayKeyForInstant,
} from "../../shared/studyTime";
import type { Env } from "./env";

// Most streaks are found in this many recent days; only a streak that reaches
// back past them needs that person's full history.
const RECENT_DAYS = 35;

interface HistorySessionRow {
  id: string;
  user_id: string;
  run_id: string | null;
  started_at_ms: number;
  ended_at_ms: number | null;
}

interface HistoryAdjustmentRow {
  user_id: string;
  study_date: string;
  delta_seconds: number;
}

// Each person's study-day totals from fromDate on, the same totals the
// calendar shows: sessions plus admin adjustments.
async function readDailySeconds(
  env: Env,
  userIds: string[],
  fromDate: string,
  nowMs: number,
): Promise<Map<string, Map<string, number>>> {
  const byUser = new Map(
    userIds.map((id) => [id, new Map<string, number>()] as const),
  );
  if (userIds.length === 0) return byUser;

  const fromMs = studyDayBounds(fromDate).startMs;
  const placeholders = userIds.map(() => "?").join(", ");
  const [sessionResult, adjustmentResult] = await Promise.all([
    env.DB.prepare(
      `SELECT id, user_id, COALESCE(run_id, id) AS run_id, started_at_ms, ended_at_ms
         FROM study_sessions
        WHERE user_id IN (${placeholders})
          AND started_at_ms < ?
          AND (ended_at_ms IS NULL OR ended_at_ms > ?)`,
    )
      .bind(...userIds, nowMs, fromMs)
      .all<HistorySessionRow>(),
    env.DB.prepare(
      `SELECT user_id, study_date, SUM(delta_seconds) AS delta_seconds
         FROM study_adjustments
        WHERE user_id IN (${placeholders})
          AND study_date >= ?
        GROUP BY user_id, study_date`,
    )
      .bind(...userIds, fromDate)
      .all<HistoryAdjustmentRow>(),
  ]);

  for (const userId of userIds) {
    const totals = aggregateSessions(
      sessionResult.results
        .filter((session) => session.user_id === userId)
        .map((session) => ({
          id: session.id,
          runId: session.run_id ?? session.id,
          startMs: session.started_at_ms,
          endMs: Math.min(session.ended_at_ms ?? nowMs, nowMs),
        })),
    );
    const days = byUser.get(userId)!;
    for (const day of totals.values()) days.set(day.date, day.totalSeconds);
    for (const adjustment of adjustmentResult.results) {
      if (adjustment.user_id !== userId) continue;
      days.set(
        adjustment.study_date,
        Math.max(
          0,
          (days.get(adjustment.study_date) ?? 0) + adjustment.delta_seconds,
        ),
      );
    }
  }

  return byUser;
}

// The signed-in person's full streak, best streak included.
export async function readStreak(
  env: Env,
  userId: string,
  nowMs = Date.now(),
): Promise<StudyStreak> {
  const history = await readDailySeconds(env, [userId], FIRST_STUDY_DATE, nowMs);
  return computeStreak(history.get(userId)!, studyDayKeyForInstant(nowMs));
}

// Current streaks for the people on a leaderboard.
export async function readLeaderboardStreaks(
  env: Env,
  userIds: string[],
  nowMs = Date.now(),
): Promise<Map<string, LeaderboardStreak>> {
  const today = studyDayKeyForInstant(nowMs);
  const recentStart = addCalendarDays(today, -(RECENT_DAYS - 1));
  const fromDate = recentStart > FIRST_STUDY_DATE ? recentStart : FIRST_STUDY_DATE;
  const recent = await readDailySeconds(env, userIds, fromDate, nowMs);

  const streaks = new Map<string, LeaderboardStreak>();
  const needFullHistory: string[] = [];
  for (const userId of userIds) {
    const { days, todayDone } = computeStreak(recent.get(userId)!, today);
    // A streak covering every recent day may go back further.
    if (fromDate > FIRST_STUDY_DATE && days >= RECENT_DAYS - 1) {
      needFullHistory.push(userId);
    }
    streaks.set(userId, { days, todayDone });
  }

  if (needFullHistory.length > 0) {
    const full = await readDailySeconds(
      env,
      needFullHistory,
      FIRST_STUDY_DATE,
      nowMs,
    );
    for (const userId of needFullHistory) {
      const { days, todayDone } = computeStreak(full.get(userId)!, today);
      streaks.set(userId, { days, todayDone });
    }
  }

  return streaks;
}
