// Workout sounds.
//
// The old version made a new AudioContext for every beep, from inside an animation
// frame. Browsers refuse to start audio outside a tap and cap how many contexts can
// exist, so most beeps were silently dropped. Here there is one context, unlocked by
// the Start tap, and sounds are scheduled on its own clock ahead of time, so they are
// on time even when the browser throttles the page.

import { settingsStore } from "../lib/settings";
import type { Cue } from "./engine";

interface Note {
  freq: number;
  at: number;
  length: number;
}

// Kept above 600 Hz: phone speakers barely reproduce anything lower.
const SOUNDS: Record<Cue, Note[]> = {
  tick: [{ freq: 880, at: 0, length: 0.11 }],
  work: [
    { freq: 1175, at: 0, length: 0.14 },
    { freq: 1568, at: 0.14, length: 0.42 },
  ],
  rest: [
    { freq: 1047, at: 0, length: 0.16 },
    { freq: 698, at: 0.17, length: 0.45 },
  ],
  done: [
    { freq: 1047, at: 0, length: 0.15 },
    { freq: 1319, at: 0.16, length: 0.15 },
    { freq: 1568, at: 0.32, length: 0.15 },
    { freq: 2093, at: 0.48, length: 0.7 },
  ],
};

let context: AudioContext | null = null;
let master: GainNode | null = null;
let scheduled: { start: number; nodes: OscillatorNode[] }[] = [];
let onResumed: (() => void) | null = null;

function applySettings(): void {
  const { volume, overrideSilent } = settingsStore.get();
  if (master && context) master.gain.setTargetAtTime(volume, context.currentTime, 0.01);
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = overrideSilent ? "playback" : "auto";
}
settingsStore.subscribe(applySettings);

/** Must be called from a tap or key press. Safe to call every time. */
export function unlockAudio(): void {
  if (!context) {
    const Context =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    context = new Context();
    master = context.createGain();
    // Stops overlapping notes clipping, and lets everything sit louder.
    const limiter = context.createDynamicsCompressor();
    master.connect(limiter).connect(context.destination);
    context.addEventListener("statechange", () => {
      if (context?.state === "running") onResumed?.();
    });
    applySettings();
    // iOS only truly unlocks once something has played during the tap.
    const silence = context.createBufferSource();
    silence.buffer = context.createBuffer(1, 1, 22050);
    silence.connect(context.destination);
    silence.start();
  }
  wakeAudio();
}

/** Recover after a phone call, a screen lock or a long time in the background. */
export function wakeAudio(): void {
  if (context && context.state !== "running" && context.state !== "closed")
    context.resume().catch(() => {});
}

export function audioState(): string {
  return context?.state ?? "none";
}

/** Called whenever audio starts running again, so sounds can be rescheduled. */
export function setAudioResumedHandler(handler: (() => void) | null): void {
  onResumed = handler;
}

function playAt(cue: Cue, start: number): OscillatorNode[] {
  if (!context || !master) return [];
  const ctx = context;
  const out = master;
  return SOUNDS[cue].map(({ freq, at, length }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = start + at;
    osc.type = "triangle"; // more presence than a sine over music and fans
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.9, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + length + 0.02);
    return osc;
  });
}

export function playNow(cue: Cue): void {
  if (context) playAt(cue, context.currentTime + 0.005);
}

const SETTLED = 0.02; // closer than this has as good as happened

export function cancelScheduled(): void {
  const now = context?.currentTime ?? 0;
  for (const item of scheduled) {
    if (item.start > now + SETTLED) item.nodes.forEach((n) => n.disconnect());
    if (item.start > now + SETTLED) item.nodes.forEach((n) => n.stop());
  }
  scheduled = [];
}

/** Replace everything still to come. `at` values are wall-clock ms, like the engine's. */
export function scheduleCues(cues: { at: number; cue: Cue }[], now: number): void {
  cancelScheduled();
  if (!context || context.state !== "running") return;
  const base = context.currentTime;
  for (const { at, cue } of cues) {
    const delay = (at - now) / 1000;
    if (delay > SETTLED) scheduled.push({ start: base + delay, nodes: playAt(cue, base + delay) });
  }
}
