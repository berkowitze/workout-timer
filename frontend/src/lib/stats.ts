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
