import { describe, expect, it } from "vitest";
import {
  computeStreak,
  STREAK_MIN_SECONDS,
  withLiveToday,
} from "../shared/streak";

const enough = STREAK_MIN_SECONDS;

function days(entries: Record<string, number>) {
  return new Map(Object.entries(entries));
}

describe("computeStreak", () => {
  it("counts days in a row through today once today has 30 minutes", () => {
    const streak = computeStreak(
      days({
        "2026-12-03": enough,
        "2026-12-04": enough + 600,
        "2026-12-05": enough,
      }),
      "2026-12-05",
    );

    expect(streak.days).toBe(3);
    expect(streak.todayDone).toBe(true);
    expect(streak.best).toBe(3);
  });

  it("keeps yesterday's streak while today is still under 30 minutes", () => {
    const streak = computeStreak(
      days({
        "2026-12-03": enough,
        "2026-12-04": enough,
        "2026-12-05": enough - 1,
      }),
      "2026-12-05",
    );

    expect(streak.days).toBe(2);
    expect(streak.todayDone).toBe(false);
  });

  it("breaks on a day under 30 minutes", () => {
    const streak = computeStreak(
      days({
        "2026-12-01": enough,
        "2026-12-02": enough,
        "2026-12-03": enough,
        "2026-12-04": 29 * 60,
        "2026-12-05": enough,
      }),
      "2026-12-05",
    );

    expect(streak.days).toBe(1);
    expect(streak.best).toBe(3);
  });

  it("is zero after a missed yesterday", () => {
    const streak = computeStreak(days({ "2026-12-03": enough }), "2026-12-05");

    expect(streak.days).toBe(0);
    expect(streak.todayDone).toBe(false);
    expect(streak.best).toBe(1);
  });

  it("does not count days before the first study day", () => {
    const streak = computeStreak(
      days({
        "2026-05-31": enough,
        "2026-06-01": enough,
        "2026-06-02": enough,
      }),
      "2026-06-02",
    );

    expect(streak.days).toBe(2);
    expect(streak.best).toBe(2);
  });

  it("lists the last seven study days ending today", () => {
    const streak = computeStreak(
      days({ "2026-12-01": enough, "2026-12-05": enough }),
      "2026-12-05",
    );

    expect(streak.week.map((day) => day.date)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(streak.week.map((day) => day.done)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      true,
    ]);
  });
});

describe("withLiveToday", () => {
  const pending = computeStreak(
    days({ "2026-12-03": enough, "2026-12-04": enough }),
    "2026-12-05",
  );

  it("lights today once the live total reaches 30 minutes", () => {
    const live = withLiveToday(pending, enough);

    expect(live.days).toBe(3);
    expect(live.todayDone).toBe(true);
    expect(live.best).toBe(3);
    expect(live.week.at(-1)).toEqual({ date: "2026-12-05", done: true });
  });

  it("leaves the streak alone below 30 minutes or when today already counts", () => {
    expect(withLiveToday(pending, enough - 1)).toBe(pending);

    const done = computeStreak(days({ "2026-12-05": enough }), "2026-12-05");
    expect(withLiveToday(done, enough * 2)).toBe(done);
  });
});
