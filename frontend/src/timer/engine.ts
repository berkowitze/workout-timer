// The workout clock, as pure functions of (state, now).
//
// Nothing here counts ticks. Elapsed time is always measured from a timestamp, so a
// frame that arrives late, or a tab that sleeps for ten minutes, changes when the
// screen updates but never what it says. When several steps have gone by, `advance`
// walks through each of them and carries the remainder into the next.

import type { Step } from "../lib/workout";

export interface Run {
  status: "running" | "paused" | "done";
  /** -1 during the get-ready countdown, then the current step. */
  index: number;
  /** Time spent in this step up to `anchor`, in ms. */
  base: number;
  /** When the clock last started, or null while stopped. */
  anchor: number | null;
  /** Time added to this step by the person. */
  extra: number;
  /** Workout time before this step began, excluding pauses and the countdown. */
  before: number;
  getReady: number;
}

export type Cue = "tick" | "work" | "rest" | "done";

export interface Entered {
  index: number;
  /** When the step really began, which may be earlier than now. */
  at: number;
}

export function startRun(steps: Step[], now: number, getReadySeconds: number): Run {
  const getReady = getReadySeconds * 1000;
  // Counted work starts when you do, so there is nothing to count down to.
  const skipCountdown = getReady === 0 || steps[0]?.exercise.type === "numeric";
  return {
    status: "running",
    index: skipCountdown ? 0 : -1,
    base: 0,
    anchor: now,
    extra: 0,
    before: 0,
    getReady,
  };
}

/** Length of the current step in ms, or null if it waits for the person. */
export function stepLength(steps: Step[], run: Run): number | null {
  if (run.index < 0) return run.getReady;
  const ex = steps[run.index]?.exercise;
  return !ex || ex.type === "numeric" ? null : ex.duration * 1000 + run.extra;
}

export function elapsed(run: Run, now: number): number {
  return run.base + (run.anchor === null ? 0 : Math.max(0, now - run.anchor));
}

export function remaining(steps: Step[], run: Run, now: number): number | null {
  const length = stepLength(steps, run);
  return length === null ? null : Math.max(0, length - elapsed(run, now));
}

/** Time spent working out so far, in ms. */
export function workoutTime(run: Run, now: number): number {
  return run.before + (run.index < 0 || run.status === "done" ? 0 : elapsed(run, now));
}

function enter(steps: Step[], run: Run, index: number, at: number): Run {
  const before = workoutTime(run, at);
  const done = index >= steps.length;
  return {
    ...run,
    status: done ? "done" : run.status,
    index: done ? steps.length : index,
    base: 0,
    extra: 0,
    before,
    anchor: done || run.status === "paused" ? null : at,
  };
}

/** Move past every step that has finished by `now`. Returns the same run if none has. */
export function advance(steps: Step[], run: Run, now: number): { run: Run; entered: Entered[] } {
  const entered: Entered[] = [];
  while (run.status === "running" && run.anchor !== null) {
    const length = stepLength(steps, run);
    if (length === null || elapsed(run, now) < length) break;
    const at = run.anchor + (length - run.base);
    run = enter(steps, run, run.index + 1, at);
    entered.push({ index: run.index, at });
  }
  return { run, entered };
}

export function pause(run: Run, now: number): Run {
  if (run.status !== "running") return run;
  return { ...run, status: "paused", base: elapsed(run, now), anchor: null };
}

export function resume(run: Run, now: number): Run {
  return run.status === "paused" ? { ...run, status: "running", anchor: now } : run;
}

/** Skip forward, or finish counted work. Stays paused if paused. */
export function next(steps: Step[], run: Run, now: number): Run {
  return run.status === "done" ? run : enter(steps, run, run.index + 1, now);
}

/** Restart this step, or go back one if it has only just begun. */
export function previous(steps: Step[], run: Run, now: number): Run {
  if (run.status === "done") return run;
  const index = elapsed(run, now) > 2000 || run.index <= 0 ? run.index : run.index - 1;
  return enter(steps, run, index, now);
}

/** Go back one step however far into this one you are, or restart the first. */
export function back(steps: Step[], run: Run, now: number): Run {
  if (run.status === "done") return run;
  return enter(steps, run, run.index > 0 ? run.index - 1 : run.index, now);
}

export function addTime(steps: Step[], run: Run, ms: number): Run {
  return run.index >= 0 && stepLength(steps, run) !== null
    ? { ...run, extra: run.extra + ms }
    : run;
}

export function cueFor(steps: Step[], index: number): Cue {
  if (index >= steps.length) return "done";
  return steps[index].exercise.type === "rest" ? "rest" : "work";
}

/**
 * Every sound from now until the workout next waits for the person, with the time each
 * is due. Handing the whole list to the audio clock up front is what keeps sounds on
 * time when the browser slows the page's own timers down.
 */
export function upcomingCues(
  steps: Step[],
  run: Run,
  now: number,
  limit = 400
): { at: number; cue: Cue }[] {
  const cues: { at: number; cue: Cue }[] = [];
  let at = now;
  while (run.status === "running" && cues.length < limit) {
    const left = remaining(steps, run, at);
    const length = stepLength(steps, run);
    if (left === null || length === null) break;
    const end = at + left;
    for (const s of [3, 2, 1]) {
      // A 3 second step should not open with its own "3".
      if (left >= s * 1000 && length > s * 1000) cues.push({ at: end - s * 1000, cue: "tick" });
    }
    cues.push({ at: end, cue: cueFor(steps, run.index + 1) });
    run = enter(steps, run, run.index + 1, end);
    at = end;
  }
  return cues;
}
