import { expect, it } from "vitest";
import type { HistoryRun } from "./api";
import { byDay, stats } from "./stats";

const on = (day: number, seconds = 600) =>
  ({
    started_at: new Date(2026, 11, day, 9).toISOString(),
    duration_seconds: seconds,
  }) as HistoryRun;
const thursday = new Date(2026, 11, 31, 12);

it("counts this week from Monday", () => {
  expect(stats([on(30), on(28), on(27)], thursday)).toMatchObject({ week: 2, weekSeconds: 1200 });
});
it("keeps a streak alive until the day is over", () => {
  expect(stats([on(30), on(29)], thursday).streak).toBe(2);
  expect(stats([on(31), on(30), on(30), on(28)], thursday).streak).toBe(2);
  expect(stats([on(29)], thursday).streak).toBe(0);
});

it("puts runs under the day they were done", () => {
  const short = { weekday: "short", month: "short", day: "numeric" } as const;
  const lastYear = {
    started_at: new Date(2025, 11, 14, 9).toISOString(),
    duration_seconds: 60,
  } as HistoryRun;
  expect(
    byDay([on(31), on(31), on(30), on(14), lastYear], thursday).map((d) => [d.day, d.runs.length])
  ).toEqual([
    ["Today", 2],
    ["Yesterday", 1],
    [new Date(2026, 11, 14).toLocaleDateString(undefined, short), 1],
    [new Date(2025, 11, 14).toLocaleDateString(undefined, { ...short, year: "numeric" }), 1],
  ]);
});
it("knows yesterday across a year", () => {
  const eve = { started_at: new Date(2025, 11, 31, 23).toISOString() } as HistoryRun;
  expect(byDay([eve], new Date(2026, 0, 1, 1))[0].day).toBe("Yesterday");
});
