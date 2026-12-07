import type { LeaderboardEntry } from "./contracts";
import { cappedSessionEndMs, isStretchCounting } from "./studyTime";

export interface LeaderboardSessionRow {
  user_id: string;
  display_name: string;
  started_at_ms: number;
  ended_at_ms: number | null;
}

export interface LeaderboardAdjustmentRow {
  user_id: string;
  display_name: string;
  delta_seconds: number;
}

interface RankedTotal {
  userId: string;
  displayName: string;
  totalSeconds: number;
  isStudying: boolean;
}

// rangeEndMs is the current time: open sessions count up to it.
export function rankLeaderboardSessions(
  rows: LeaderboardSessionRow[],
  rangeStartMs: number,
  rangeEndMs: number,
  adjustments: LeaderboardAdjustmentRow[] = [],
): LeaderboardEntry[] {
  const totals = new Map<
    string,
    { displayName: string; totalMs: number; isStudying: boolean }
  >();

  for (const row of rows) {
    const overlapStart = Math.max(row.started_at_ms, rangeStartMs);
    const sessionEndMs = cappedSessionEndMs(
      row.started_at_ms,
      row.ended_at_ms ?? rangeEndMs,
    );
    const overlapEnd = Math.min(sessionEndMs, rangeEndMs);

    if (overlapEnd <= overlapStart) continue;

    const current = totals.get(row.user_id) ?? {
      displayName: row.display_name,
      totalMs: 0,
      isStudying: false,
    };
    current.totalMs += overlapEnd - overlapStart;
    current.isStudying ||=
      row.ended_at_ms === null &&
      isStretchCounting(row.started_at_ms, rangeEndMs);
    totals.set(row.user_id, current);
  }

  for (const adjustment of adjustments) {
    const current = totals.get(adjustment.user_id) ?? {
      displayName: adjustment.display_name,
      totalMs: 0,
      isStudying: false,
    };
    current.totalMs += adjustment.delta_seconds * 1000;
    totals.set(adjustment.user_id, current);
  }

  const sorted: RankedTotal[] = [...totals.entries()]
    .map(([userId, total]) => ({
      userId,
      displayName: total.displayName,
      totalSeconds: Math.round(total.totalMs / 1000),
      isStudying: total.isStudying,
    }))
    .filter((entry) => entry.totalSeconds > 0)
    .sort(
      (a, b) =>
        b.totalSeconds - a.totalSeconds ||
        a.displayName.localeCompare(b.displayName),
    );

  let previousSeconds = -1;
  let previousRank = 0;

  return sorted.map((entry, index) => {
    const rank =
      entry.totalSeconds === previousSeconds ? previousRank : index + 1;
    previousSeconds = entry.totalSeconds;
    previousRank = rank;

    return {
      rank,
      user: {
        id: entry.userId,
        displayName: entry.displayName,
      },
      totalSeconds: entry.totalSeconds,
      isStudying: entry.isStudying,
      // Filled in by the Worker, which reads each person's history.
      streak: { days: 0, todayDone: false },
    };
  });
}
