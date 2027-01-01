import { describe, expect, it } from "vitest";
import { expand, type Exercise } from "../lib/workout";
import {
  addTime,
  advance,
  back,
  elapsed,
  next,
  pause,
  previous,
  remaining,
  resume,
  startRun,
  upcomingCues,
  workoutTime,
} from "./engine";

const T0 = 1_700_000_000_000;
const work = (duration: number, name = "plank"): Exercise => ({ type: "timed", name, duration });
const rest = (duration: number): Exercise => ({ type: "rest", duration });
const reps = (count: number): Exercise => ({ type: "numeric", name: "pushups", count });
const s = (n: number) => T0 + n * 1000;

describe("engine", () => {
  const steps = expand([{ type: "loop", rounds: 3, exercises: [work(20), rest(10)] }]);

  it("drops the rest after the last exercise", () => {
    expect(steps.map((x) => x.exercise.type)).toEqual(["timed", "rest", "timed", "rest", "timed"]);
  });

  it("counts down, then runs every step to the end", () => {
    let run = startRun(steps, T0, 10);
    expect(run.index).toBe(-1);
    const visited: number[] = [];
    for (let t = T0; run.status !== "done"; t += 16) {
      const r = advance(steps, run, t);
      run = r.run;
      visited.push(...r.entered.map((e) => e.index));
    }
    expect(visited).toEqual([0, 1, 2, 3, 4, 5]);
    expect(workoutTime(run, s(999))).toBe(80_000);
  });

  it("is idempotent: advancing twice at the same moment never skips a step", () => {
    let run = startRun(steps, T0, 0);
    run = advance(steps, run, s(20)).run;
    expect(run.index).toBe(1);
    const again = advance(steps, run, s(20));
    expect(again.run).toBe(run);
    expect(again.entered).toEqual([]);
  });

  it("catches up after the page was asleep, carrying the remainder", () => {
    const run = startRun(steps, T0, 0);
    const r = advance(steps, run, s(53)); // 20 + 10 + 20 = 50, so 3s into the second rest
    expect(r.run.index).toBe(3);
    expect(r.entered.map((e) => e.at)).toEqual([s(20), s(30), s(50)]);
    expect(remaining(steps, r.run, s(53))).toBe(7000);
  });

  it("does not drift when frames arrive late", () => {
    let run = startRun(steps, T0, 0);
    for (let t = T0; t <= s(65); t += 733) run = advance(steps, run, t).run;
    run = advance(steps, run, s(65)).run;
    expect(run.index).toBe(4);
    expect(elapsed(run, s(65))).toBe(5000);
  });

  it("stops the clock while paused", () => {
    let run = pause(startRun(steps, T0, 0), s(5));
    expect(advance(steps, run, s(500)).run).toBe(run);
    expect(remaining(steps, run, s(500))).toBe(15_000);
    run = resume(run, s(500));
    expect(remaining(steps, run, s(505))).toBe(10_000);
    expect(workoutTime(run, s(505))).toBe(10_000);
  });

  it("skips cleanly while paused and stays paused", () => {
    let run = next(steps, pause(startRun(steps, T0, 0), s(5)), s(60));
    expect(run.status).toBe("paused");
    expect(run.index).toBe(1);
    expect(remaining(steps, run, s(90))).toBe(10_000);
    run = resume(run, s(100));
    expect(remaining(steps, run, s(104))).toBe(6000);
  });

  it("goes back: restarts the step, or the one before if it just began", () => {
    const run = advance(steps, startRun(steps, T0, 0), s(25)).run;
    expect(previous(steps, run, s(25))).toMatchObject({ index: 1, base: 0 });
    const fresh = advance(steps, startRun(steps, T0, 0), s(21)).run;
    expect(previous(steps, fresh, s(21)).index).toBe(0);
  });

  it("goes back a step however far into this one it is", () => {
    const run = advance(steps, startRun(steps, T0, 0), s(25)).run;
    expect(back(steps, run, s(25))).toMatchObject({ index: 0, base: 0 });
    expect(back(steps, startRun(steps, T0, 0), s(5))).toMatchObject({ index: 0, base: 0 });
  });

  it("adds time to the current step only", () => {
    let run = advance(steps, startRun(steps, T0, 0), s(25)).run;
    run = addTime(steps, run, 15_000);
    expect(remaining(steps, run, s(25))).toBe(20_000);
    run = advance(steps, run, s(45)).run;
    expect(run.index).toBe(2);
    expect(remaining(steps, run, s(45))).toBe(20_000);
  });

  it("waits for the person on counted work, with no countdown before it", () => {
    const mixed = expand([reps(10), work(5), reps(20)]);
    let run = startRun(mixed, T0, 10);
    expect(run.index).toBe(0);
    run = advance(mixed, run, s(3600)).run;
    expect(run.index).toBe(0);
    run = next(mixed, run, s(3600));
    run = advance(mixed, run, s(3700)).run;
    expect(run.index).toBe(2);
    run = next(mixed, run, s(3700));
    expect(run.status).toBe("done");
    expect(workoutTime(run, s(9999))).toBe(3_700_000);
  });
});

describe("cues", () => {
  const at = (cues: { at: number; cue: string }[]) => cues.map((c) => [(c.at - T0) / 1000, c.cue]);

  it("covers the whole stretch up to the next counted exercise", () => {
    const steps = expand([work(5), rest(4), reps(10), work(5)]);
    expect(at(upcomingCues(steps, startRun(steps, T0, 0), T0))).toEqual([
      [2, "tick"],
      [3, "tick"],
      [4, "tick"],
      [5, "rest"],
      [6, "tick"],
      [7, "tick"],
      [8, "tick"],
      [9, "work"],
    ]);
  });

  it("ends with the finish sound", () => {
    const steps = expand([work(2)]);
    expect(at(upcomingCues(steps, startRun(steps, T0, 0), T0))).toEqual([
      [1, "tick"],
      [2, "done"],
    ]);
  });

  it("only includes what is still ahead", () => {
    const steps = expand([work(10)]);
    expect(at(upcomingCues(steps, startRun(steps, T0, 0), s(8.5)))).toEqual([
      [9, "tick"],
      [10, "done"],
    ]);
  });

  it("is silent while paused", () => {
    const steps = expand([work(10)]);
    expect(upcomingCues(steps, pause(startRun(steps, T0, 0), s(1)), s(1))).toEqual([]);
  });
});
