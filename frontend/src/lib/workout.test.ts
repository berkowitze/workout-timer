import { expect, it } from "vitest";
import {
  expand,
  formatAmount,
  formatSeconds,
  formatTotal,
  parseDuration,
  type Exercise,
} from "./workout";

it("parses the ways people write durations", () => {
  const cases: [string, number | null][] = [
    ["90", 90],
    ["1:30", 90],
    ["1:05:00", 3900],
    ["45s", 45],
    ["2m", 120],
    ["2 min", 120],
    ["1m30s", 90],
    ["1h", 3600],
    ["", null],
    ["abc", null],
    ["0", null],
    ["1:3", null],
  ];
  for (const [text, want] of cases) expect([text, parseDuration(text)]).toEqual([text, want]);
});

it("formats durations and amounts", () => {
  expect([45, 60, 90, 600, 3600, 3900].map(formatSeconds)).toEqual([
    "45s",
    "1 min",
    "1:30",
    "10 min",
    "1:00:00",
    "1:05:00",
  ]);
  expect(formatAmount({ type: "numeric", name: "row", count: 500, unit: "meters" })).toBe("500 m");
  expect(formatAmount({ type: "numeric", name: "pushups" })).toBe("max");
});

it("tracks nested rounds", () => {
  const steps = expand([
    {
      type: "loop",
      rounds: 2,
      exercises: [
        { type: "loop", rounds: 2, exercises: [{ type: "timed", name: "run", duration: 30 }] },
      ],
    },
  ]);
  expect(steps.map((s) => s.rounds.map((r) => r.round).join("."))).toEqual([
    "1.1",
    "1.2",
    "2.1",
    "2.2",
  ]);
  expect(formatTotal(steps)).toBe("2 min");
});

it("totals a workout", () => {
  // The same cases as in backend/tests/test_sharing.py, which writes link previews.
  const total = (...exercises: Exercise[]) => formatTotal(expand(exercises));
  const timed = (duration: number): Exercise => ({ type: "timed", name: "x", duration });
  const reps = (count?: number, unit?: string): Exercise => ({
    type: "numeric",
    name: "x",
    count,
    unit,
  });
  expect(total(timed(45))).toBe("45s");
  expect(total(timed(60), timed(60))).toBe("2 min");
  expect(total(timed(60), timed(30))).toBe("1:30");
  expect(total(timed(3600), timed(300))).toBe("1:05:00");
  expect(total(reps(20))).toBe("about 1 min");
  expect(total(reps())).toBe("about 1 min");
  expect(total(reps(5, "km"))).toBe("about 28 min");
  expect(total(reps(400, "meters"))).toBe("about 2 min");
});
