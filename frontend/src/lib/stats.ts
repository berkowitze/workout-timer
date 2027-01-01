import type { HistoryRun } from "./api";

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Weeks start on Monday, in the person's own time zone. */
export function weekStart(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
}

export function stats(runs: HistoryRun[], now = new Date()) {
  const monday = weekStart(now);
  const thisWeek = runs.filter((r) => new Date(r.started_at) >= monday);
  const days = new Set(runs.map((r) => dayKey(new Date(r.started_at))));
  // Today not being done yet does not break a streak.
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(dayKey(day))) day.setDate(day.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(day))) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  return {
    week: thisWeek.length,
    weekSeconds: thisWeek.reduce((sum, r) => sum + (r.duration_seconds ?? 0), 0),
    streak,
  };
}

const heading = (d: Date, now: Date) => {
  const day = (back: number) =>
    dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
  if (dayKey(d) === day(0)) return "Today";
  if (dayKey(d) === day(1)) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
};

/** Runs under a heading for each day, keeping the order they came in. */
export function byDay(runs: HistoryRun[], now = new Date()) {
  const days: { day: string; runs: HistoryRun[] }[] = [];
  for (const run of runs) {
    const day = heading(new Date(run.started_at), now);
    if (days.at(-1)?.day === day) days.at(-1)!.runs.push(run);
    else days.push({ day, runs: [run] });
  }
  return days;
}
