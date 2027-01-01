// The workout data model (same JSON the API stores) and everything derived from it.

export interface Timed {
  type: "timed";
  name: string;
  duration: number;
  instruction?: string;
}
export interface Rest {
  type: "rest";
  duration: number;
}
export interface Reps {
  type: "numeric";
  name: string;
  /** Missing means "as many as you can". */
  count?: number;
  unit?: string;
  instruction?: string;
}
export interface Loop {
  type: "loop";
  rounds: number;
  exercises: Exercise[];
}
export type Leaf = Timed | Rest | Reps;
export type Exercise = Leaf | Loop;

/** One thing to do, after every round has been written out. */
export interface Step {
  exercise: Leaf;
  /** Innermost round last. */
  rounds: { round: number; of: number }[];
}

export function expand(exercises: Exercise[]): Step[] {
  const walk = (list: Exercise[], rounds: Step["rounds"]): Step[] =>
    list.flatMap((ex) =>
      ex.type === "loop"
        ? Array.from({ length: ex.rounds }, (_, i) =>
            walk(ex.exercises, [...rounds, { round: i + 1, of: ex.rounds }])
          ).flat()
        : [{ exercise: ex, rounds }]
    );
  const steps = walk(exercises, []);
  // Nothing comes after a final rest, so there is no reason to sit through it.
  while (steps.length > 0 && steps[steps.length - 1].exercise.type === "rest") steps.pop();
  return steps;
}

// Rough seconds per unit, only used to say "about 20 min".
const PACE: [RegExp, number][] = [
  [/^(m|meters?|metres?)$/i, 0.3],
  [/^(km|kilomet(er|re)s?)$/i, 330],
  [/^miles?$/i, 540],
  [/^cal(orie)?s?$/i, 4],
  [/side|leg|arm|each/i, 6],
  [/^breaths?$/i, 5],
];

export function stepSeconds(ex: Leaf): number {
  if (ex.type !== "numeric") return ex.duration;
  const pace = PACE.find(([re]) => ex.unit && re.test(ex.unit))?.[1] ?? 3;
  return Math.max(5, (ex.count ?? 15) * pace);
}

/** Total time, and whether it is a guess (anything counted has no fixed length). */
export function totalTime(steps: Step[]): { seconds: number; exact: boolean } {
  return {
    seconds: steps.reduce((sum, s) => sum + stepSeconds(s.exercise), 0),
    exact: steps.every((s) => s.exercise.type !== "numeric"),
  };
}

export function formatTotal(steps: Step[]): string {
  const { seconds, exact } = totalTime(steps);
  if (exact) return formatSeconds(seconds);
  return `about ${Math.max(1, Math.round(seconds / 60))} min`;
}

/** 45s, 2 min, 1:30, 1:05:00 */
export function formatSeconds(total: number): string {
  const s = Math.round(total);
  if (s < 60) return `${s}s`;
  if (s % 60 === 0 && s < 3600) return `${s / 60} min`;
  return formatClock(s);
}

/** 0:45, 12:05, 1:05:00 */
export function formatClock(total: number): string {
  const s = Math.max(0, Math.round(total));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Accepts 90, 1:30, 1:05:00, 90s, 2m, 2 min, 1m30s. Null if it makes no sense. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  const clock = t.match(/^(?:(\d+):)?(\d{1,3}):(\d{2})$/);
  let seconds: number;
  if (clock) {
    seconds = Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  } else {
    const parts = t.match(
      /^(?:(\d+)\s*h[a-z]*)?\s*(?:(\d+)\s*m[a-z]*)?\s*(?:(\d+)\s*(?:s[a-z]*)?)?$/
    );
    if (!t || !parts) return null;
    seconds = Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0);
  }
  return seconds >= 1 && seconds <= 86_400 ? seconds : null;
}

const SHORT_UNITS: Record<string, string> = {
  meters: "m",
  meter: "m",
  calories: "cal",
  calorie: "cal",
  kilometers: "km",
  kilometer: "km",
};

const shortUnit = (unit: string) => SHORT_UNITS[unit.toLowerCase()] ?? unit;

export function formatAmount(ex: Leaf): string {
  if (ex.type !== "numeric") return formatSeconds(ex.duration);
  if (ex.count === undefined) return "max";
  if (!ex.unit) return `${ex.count}`;
  return `${ex.count} ${shortUnit(ex.unit)}`;
}

/** The amount for a small block, and the unit to write beside it if it is too long to fit. */
export function splitAmount(ex: Leaf): { amount: string; unit?: string } {
  if (ex.type !== "numeric" || !ex.unit) return { amount: formatAmount(ex) };
  if (ex.count !== undefined && shortUnit(ex.unit).length <= 3) return { amount: formatAmount(ex) };
  return { amount: `${ex.count ?? "max"}`, unit: ex.unit };
}

export function stepName(ex: Leaf): string {
  return ex.type === "rest" ? "Rest" : ex.name.charAt(0).toUpperCase() + ex.name.slice(1);
}

/** Plain-text version, for copying and sharing. */
export function toText(exercises: Exercise[], indent = ""): string {
  return exercises
    .map((ex) => {
      if (ex.type === "loop")
        return `${indent}${ex.rounds} rounds:\n${toText(ex.exercises, indent + "  ")}`;
      const note = "instruction" in ex && ex.instruction ? ` (${ex.instruction})` : "";
      return `${indent}${formatAmount(ex)} ${stepName(ex).toLowerCase()}${note}`;
    })
    .join("\n");
}

/** What is in a workout: "Squats, push-ups, plank and 2 more". */
export function summary(exercises: Exercise[]): string {
  const names = new Map<string, string>();
  const walk = (list: Exercise[]) => {
    for (const ex of list) {
      if (ex.type === "loop") walk(ex.exercises);
      else if (ex.type !== "rest") {
        const name = ex.name.trim();
        const key = name.toLowerCase();
        if (name && !names.has(key)) names.set(key, name);
      }
    }
  };
  walk(exercises);
  const all = [...names.values()].map((name, i) =>
    i === 0
      ? name.charAt(0).toUpperCase() + name.slice(1)
      : // Leave "KB" and "RDL" alone.
        name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())
  );
  if (all.length > 3) return `${all.slice(0, 3).join(", ")} and ${all.length - 3} more`;
  const last = all.pop() ?? "";
  return all.length ? `${all.join(", ")} and ${last}` : last;
}
