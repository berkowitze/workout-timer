// The workout being run right now: the engine plus everything it drives (sound, speech,
// vibration, wake lock, saving progress). It lives outside React so that re-renders can
// neither restart it nor run a step change twice.

import { api } from "../lib/api";
import { guestId } from "../lib/id";
import { settingsStore } from "../lib/settings";
import { createStore, useStore } from "../lib/store";
import { expand, totalTime, type Exercise, type Step } from "../lib/workout";
import * as engine from "./engine";
import * as sound from "./sound";
import { announcement, say, stopSpeaking, unlockSpeech } from "./speech";

interface Session {
  name: string;
  exercises: Exercise[];
  /** Set when this is a saved workout, so the run counts towards it. */
  workoutId: string | null;
  run: engine.Run;
  attemptId: string | null;
  /** Last time the page was known to be alive, to tell a reload from a walk away. */
  seenAt: number;
}

const store = createStore<Session | null>(null, {
  key: "countdown.run",
  revive: (saved) => {
    const s = saved as Session | null;
    if (!s?.run || !Array.isArray(s.exercises)) return null;
    // Come back paused at the moment the page went away, rather than having the
    // workout carry on without anyone.
    return { ...s, run: engine.pause(s.run, s.seenAt) };
  },
});

let steps: Step[] = expand(store.get()?.exercises ?? []);
let timer: number | undefined;
let wakeLock: WakeLockSentinel | null = null;

export const useSession = () => useStore(store);
export const getSession = () => store.get();
export const sessionSteps = () => steps;

function update(run: engine.Run): void {
  const session = store.get();
  if (session) store.set({ ...session, run, seenAt: Date.now() });
}

function syncSound(now: number): void {
  const session = store.get();
  if (session?.run.status === "running")
    sound.scheduleCues(engine.upcomingCues(steps, session.run, now), now);
  else sound.cancelScheduled();
}
sound.setAudioResumedHandler(() => syncSound(Date.now()));

function vibrate(pattern: number[]): void {
  if (settingsStore.get().vibrate) navigator.vibrate?.(pattern);
}

function announce(index: number): void {
  vibrate(index >= steps.length ? [200, 100, 200, 100, 400] : [200]);
  // Let the chime finish first.
  window.setTimeout(() => {
    if (store.get()?.run.index === index) say(announcement(steps, index));
  }, 450);
}

function report(run: engine.Run, now: number): void {
  const id = store.get()?.attemptId;
  if (!id || run.index < 0) return;
  const done = run.status === "done";
  api
    .updateAttempt(id, {
      exercises_completed: Math.min(run.index, steps.length),
      duration_seconds: Math.round(engine.workoutTime(run, now) / 1000),
      ...(done ? { status: "completed" } : {}),
    })
    .catch(() => {});
}

function tick(): void {
  const session = store.get();
  if (!session) return;
  const now = Date.now();
  const { run, entered } = engine.advance(steps, session.run, now);
  if (entered.length > 0) {
    update(run);
    syncSound(now);
    const last = entered[entered.length - 1];
    if (now - last.at < 1500) announce(last.index); // stale news after a long sleep
    report(run, now);
    if (run.status === "done") stopClock();
  } else if (now - session.seenAt > 1000) {
    update(session.run);
  }
}

async function holdScreen(): Promise<void> {
  if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (store.get()?.run.status === "running") wakeLock = lock;
    else void lock.release();
  } catch {
    // Low battery mode, or not allowed. The timer still works.
  }
}

function startClock(): void {
  if (timer === undefined) timer = window.setInterval(tick, 50);
  void holdScreen();
}

function stopClock(): void {
  window.clearInterval(timer);
  timer = undefined;
  void wakeLock?.release().catch(() => {});
  wakeLock = null;
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || store.get()?.run.status !== "running") return;
  sound.wakeAudio();
  tick();
  syncSound(Date.now());
  void holdScreen(); // the browser drops the lock whenever the page is hidden
});

/** Call from a tap: this is what unlocks sound. */
export function begin(workout: {
  name: string;
  exercises: Exercise[];
  workoutId: string | null;
}): boolean {
  const expanded = expand(workout.exercises);
  if (expanded.length === 0) return false;
  end();
  steps = expanded;
  sound.unlockAudio();
  unlockSpeech();
  const now = Date.now();
  const run = engine.startRun(steps, now, settingsStore.get().getReady);
  store.set({ ...workout, run, attemptId: null, seenAt: now });
  syncSound(now);
  startClock();
  if (run.index === 0) {
    sound.playNow(engine.cueFor(steps, 0));
    announce(0);
  }

  const { seconds, exact } = totalTime(steps);
  api
    .startAttempt({
      ...(workout.workoutId ? { workout_id: workout.workoutId } : {}),
      name: workout.name,
      exercises: workout.exercises,
      anonymous_id: guestId(),
      total_exercises: steps.length,
      numeric_exercise_count: steps.filter((s) => s.exercise.type === "numeric").length,
      ...(exact ? { expected_duration_seconds: seconds } : {}),
    })
    .then(({ id }) => {
      const session = store.get();
      if (!session || session.exercises !== workout.exercises || session.attemptId) return;
      store.set({ ...session, attemptId: id });
      report(session.run, Date.now()); // in case it moved on while we waited
    })
    .catch(() => {}); // history is a bonus; never get in the way of the workout
  return true;
}

function change(fn: (run: engine.Run, now: number) => engine.Run): void {
  tick(); // settle anything that has already finished before acting on it
  const session = store.get();
  if (!session) return;
  sound.unlockAudio();
  const now = Date.now();
  const before = session.run;
  const run = fn(before, now);
  if (run === before) return;
  update(run);
  syncSound(now);
  if (run.status === "running") startClock();
  else stopClock();
  if (run.index !== before.index) {
    stopSpeaking();
    sound.playNow(engine.cueFor(steps, run.index));
    announce(run.index);
    report(run, now);
  }
}

export const controls = {
  toggle: () =>
    change((run, now) =>
      run.status === "paused" ? engine.resume(run, now) : engine.pause(run, now)
    ),
  pause: () => change(engine.pause),
  next: () => change((run, now) => engine.next(steps, run, now)),
  previous: () => change((run, now) => engine.previous(steps, run, now)),
  back: () => change((run, now) => engine.back(steps, run, now)),
  addTime: (seconds: number) => change((run) => engine.addTime(steps, run, seconds * 1000)),
};

/** Leave the workout, keeping how far it got in history. */
export function end(): void {
  const session = store.get();
  if (!session) return;
  if (session.run.status !== "done") report(session.run, Date.now());
  stopClock();
  sound.cancelScheduled();
  stopSpeaking();
  store.set(null);
}

export const remainingMs = (run: engine.Run, now: number) => engine.remaining(steps, run, now);
export const stepMs = (run: engine.Run) => engine.stepLength(steps, run);
export const workoutMs = engine.workoutTime;
