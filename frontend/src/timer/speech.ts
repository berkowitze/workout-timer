import { settingsStore } from "../lib/settings";
import { stepName, type Leaf, type Step } from "../lib/workout";

const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;

/** iOS stays mute until something has been spoken from a tap. */
export function unlockSpeech(): void {
  if (!synth || !settingsStore.get().voice) return;
  const silent = new SpeechSynthesisUtterance(" ");
  silent.volume = 0;
  synth.speak(silent);
}

function spokenSeconds(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const minutes = m ? `${m} minute${m > 1 ? "s" : ""}` : "";
  return [minutes, s ? `${s} second${s > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ");
}

function describe(ex: Leaf): string {
  if (ex.type !== "numeric") return `${stepName(ex)}, ${spokenSeconds(ex.duration)}`;
  const amount = ex.count === undefined ? "max" : `${ex.count}${ex.unit ? ` ${ex.unit}` : ""}`;
  return `${amount} ${ex.name}`;
}

export function announcement(steps: Step[], index: number): string {
  const step = steps[index];
  if (!step) return "Workout complete";
  const following = steps[index + 1]?.exercise;
  if (step.exercise.type === "rest" && following) {
    return `Rest, ${spokenSeconds(step.exercise.duration)}. Next, ${describe(following)}`;
  }
  return describe(step.exercise);
}

export function say(text: string): void {
  const { voice, volume } = settingsStore.get();
  if (!synth || !voice || volume === 0) return;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.volume = Math.min(1, volume + 0.2);
  utterance.lang = "en-US";
  synth.speak(utterance);
}

export function stopSpeaking(): void {
  synth?.cancel();
}
