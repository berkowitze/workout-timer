import { expect, it } from "vitest";
import type { HistoryRun } from "./api";
import { stats } from "./stats";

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
