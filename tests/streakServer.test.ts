import { describe, expect, it, vi } from "vitest";
import type { Env } from "../worker/lib/env";
import { readLeaderboardStreaks } from "../worker/lib/streak";
import { addCalendarDays, studyDayBounds } from "../shared/studyTime";

const today = "2026-12-06";
const nowMs = Date.parse("2026-12-06T12:00:00Z");

// A 45-minute session at 08:00 Istanbul time on each given study day.
function sessionsOn(userId: string, dates: string[]) {
  return dates.map((date) => {
    const start = studyDayBounds(date).startMs + 2 * 60 * 60 * 1000;
    return {
      id: `${userId}-${date}`,
      user_id: userId,
      run_id: null,
      started_at_ms: start,
      ended_at_ms: start + 45 * 60 * 1000,
    };
  });
}

function daysBack(count: number, from = today) {
  return Array.from({ length: count }, (_, index) =>
    addCalendarDays(from, -index),
  );
}

function createEnv(sessions: ReturnType<typeof sessionsOn>) {
  const queries: Array<{ sql: string; args: unknown[] }> = [];
  const env = {
    DB: {
      prepare: vi.fn((sql: string) => {
        let args: unknown[] = [];
        const statement = {
          bind: (...values: unknown[]) => {
            args = values;
            queries.push({ sql, args });
            return statement;
          },
          all: async () => {
            if (!sql.includes("study_sessions")) return { results: [] };
            const fromMs = args.at(-1) as number;
            return {
              results: sessions.filter(
                (session) =>
                  args.includes(session.user_id) &&
                  (session.ended_at_ms ?? Infinity) > fromMs,
              ),
            };
          },
        };
        return statement;
      }),
    },
  } as unknown as Env;
  return { env, queries };
}

describe("readLeaderboardStreaks", () => {
  it("reads recent days for everyone and full history only for long streaks", async () => {
    const { env, queries } = createEnv([
      ...sessionsOn("ada", daysBack(40)),
      ...sessionsOn("bo", daysBack(2, addCalendarDays(today, -1))),
      ...sessionsOn("cy", [addCalendarDays(today, -3)]),
    ]);

    const streaks = await readLeaderboardStreaks(env, ["ada", "bo", "cy"], nowMs);

    expect(streaks.get("ada")).toEqual({ days: 40, todayDone: true });
    expect(streaks.get("bo")).toEqual({ days: 2, todayDone: false });
    expect(streaks.get("cy")).toEqual({ days: 0, todayDone: false });

    const sessionQueries = queries.filter((query) =>
      query.sql.includes("study_sessions"),
    );
    expect(sessionQueries).toHaveLength(2);
    expect(sessionQueries[1].args.slice(0, -2)).toEqual(["ada"]);
  });

  it("does not query when nobody is listed", async () => {
    const { env, queries } = createEnv([]);

    expect(await readLeaderboardStreaks(env, [], nowMs)).toEqual(new Map());
    expect(queries).toHaveLength(0);
  });
});
