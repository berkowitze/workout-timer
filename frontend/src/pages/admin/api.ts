import { request } from "../../lib/api";

export type Metric = "attempts" | "workouts" | "signups";
export type Sort = "popularity" | "recent";

interface Volume {
  total: number;
  last_7d: number;
  last_30d: number;
}
export interface Summary {
  volume: { workouts: Volume; users: Volume; attempts: Volume };
  completion_rate: number | null;
  progress_distribution: { bucket: string; count: number }[];
  duration_comparison: {
    sample_count: number;
    avg_actual_seconds: number | null;
    avg_expected_seconds: number | null;
    avg_ratio: number | null;
  };
  audience: {
    authenticated_attempts: number;
    guest_attempts: number;
    returning_guests: number;
    saved_attempts: number;
    ad_hoc_attempts: number;
  };
}
/** People who first came in the period, by how they arrived, and what they have done since. */
export interface SourceRow {
  source: string;
  people: number;
  built: number;
  started: number;
  finished: number;
  signed_up: number;
  came_back: number;
}
export interface Visits {
  sources: SourceRow[];
  links: { shared: number; opened: number; started: number };
}
export interface Point {
  date: string;
  count: number;
}
export interface WorkoutRow {
  id: string;
  name: string;
  created_at: string | null;
  attempt_count: number;
}
export interface Attempt {
  id: string;
  anonymous_id: string | null;
  user_email: string | null;
  status: string;
  total_exercises: number;
  exercises_completed: number;
  duration_seconds: number | null;
  started_at: string | null;
}
export interface ExerciseInput {
  name: string;
  aliases: string[];
  description: string | null;
  video_url: string | null;
  needs_equipment: boolean;
}
export interface Exercise extends ExerciseInput {
  id: string;
}
export interface Term {
  id: string;
  raw_name: string;
  seen_count: number;
  last_seen_at: string | null;
}

export const admin = {
  summary: () => request<Summary>("GET", "/admin/summary"),
  visits: (days: number) => request<Visits>("GET", `/admin/visits?days=${days}`),
  timeseries: (metric: Metric, days: number) =>
    request<Point[]>("GET", `/admin/timeseries?metric=${metric}&days=${days}`),
  workouts: (sort: Sort) => request<WorkoutRow[]>("GET", `/admin/workouts?sort=${sort}&limit=50`),
  attempts: (workoutId: string) =>
    request<Attempt[]>("GET", `/admin/workouts/${workoutId}/attempts`),
  exercises: () => request<Exercise[]>("GET", "/admin/exercises"),
  createExercise: (body: ExerciseInput) => request<Exercise>("POST", "/admin/exercises", body),
  updateExercise: (id: string, body: ExerciseInput) =>
    request<Exercise>("PUT", `/admin/exercises/${id}`, body),
  deleteExercise: (id: string) => request<void>("DELETE", `/admin/exercises/${id}`),
  unmatched: (resolved: boolean) =>
    request<Term[]>("GET", `/admin/exercises/unmatched?resolved=${resolved}`),
  resolve: (
    id: string,
    body: { action: "alias"; exercise_id: string } | ({ action: "create" } & ExerciseInput)
  ) => request<Exercise>("POST", `/admin/exercises/unmatched/${id}/resolve`, body),
};
