import type { Exercise } from "./workout";

export interface User {
  id: string;
  email: string;
  is_admin: boolean;
}
/** "link" means anyone who has the link can open it, but it is listed nowhere. */
export type Visibility = "private" | "link" | "public";
export interface SavedWorkout {
  id: string;
  name: string;
  exercises: Exercise[];
  visibility: Visibility;
  is_mine: boolean;
  created_at: string | null;
  runs?: number;
}
export interface HistoryRun {
  id: string;
  workout_id: string;
  name: string;
  exercises: Exercise[];
  status: string;
  total_exercises: number;
  exercises_completed: number;
  duration_seconds: number | null;
  started_at: string;
}
export interface ExerciseMatch {
  exercise_id: string;
  name: string;
  confidence: number;
  needs_equipment: boolean;
  description: string | null;
  video_url: string | null;
}

/** `message` is always fit to show. `status` is 0 when the server was never reached. */
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let onSignedOut = () => {};
/** Called when the server says a signed-in session has ended. */
export function setSignedOutHandler(handler: () => void): void {
  onSignedOut = handler;
}

interface Options {
  signal?: AbortSignal;
  /** Let the request finish even if the page closes. */
  keepalive?: boolean;
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: Options = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...options,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(
      "Can't reach the server. Check your connection and try again.",
      0,
      "offline"
    );
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code: string = data?.code ?? `http_${response.status}`;
    // Only this exact answer means "signed out". A wrong password, a server error or
    // a dropped connection must never end someone's session.
    if (response.status === 401 && code === "signed_out") onSignedOut();
    throw new ApiError(data?.error ?? "Something went wrong. Try again.", response.status, code);
  }
  return data as T;
}

export const api = {
  me: () => request<{ user: User | null }>("GET", "/auth/me"),
  login: (email: string, password: string) =>
    request<{ user: User }>("POST", "/auth/login", { email, password }),
  register: (email: string, password: string) =>
    request<{ user: User }>("POST", "/auth/register", { email, password }),
  forgotPassword: (email: string) => request<void>("POST", "/auth/password/forgot", { email }),
  resetPassword: (token: string, password: string) =>
    request<{ user: User }>("POST", "/auth/password/reset", { token, password }),
  deleteAccount: (email: string) => request<void>("POST", "/auth/delete-account", { email }),
  logout: () => request<void>("POST", "/auth/logout"),

  parse: (
    body: {
      text: string;
      current_exercises?: Exercise[];
      current_name?: string;
      session_id?: string;
      /** Only when signed out. Gets a few tries without an account. */
      anonymous_id?: string;
    },
    signal?: AbortSignal
  ) =>
    request<{
      name: string;
      exercises: Exercise[];
      session_id: string;
      guest_tries_left: number | null;
    }>("POST", "/parse-workout", body, {
      signal,
    }),

  listWorkouts: (
    params: { scope: "mine" | "community"; q?: string; sort?: string; page?: number },
    signal?: AbortSignal
  ) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value));
    return request<{ workouts: SavedWorkout[]; has_more: boolean }>(
      "GET",
      `/workouts?${query}`,
      undefined,
      {
        signal,
      }
    );
  },
  getWorkout: (id: string) => request<SavedWorkout>("GET", `/workouts/${encodeURIComponent(id)}`),
  createWorkout: (body: { name: string; exercises: Exercise[]; visibility?: Visibility }) =>
    request<SavedWorkout>("POST", "/workouts", body),
  updateWorkout: (
    id: string,
    body: { name?: string; exercises?: Exercise[]; visibility?: Visibility }
  ) => request<SavedWorkout>("PATCH", `/workouts/${id}`, body),
  deleteWorkout: (id: string) => request<void>("DELETE", `/workouts/${id}`),

  startAttempt: (body: {
    workout_id?: string;
    name: string;
    exercises: Exercise[];
    anonymous_id: string;
    total_exercises: number;
    numeric_exercise_count: number;
    expected_duration_seconds?: number;
  }) => request<{ id: string; workout_id: string }>("POST", "/attempts", body),
  updateAttempt: (
    id: string,
    body: { exercises_completed?: number; duration_seconds?: number; status?: string }
  ) => request<unknown>("PATCH", `/attempts/${id}`, body, { keepalive: true }),
  history: () => request<{ runs: HistoryRun[]; has_more: boolean }>("GET", "/history"),
  claimRuns: (anonymous_id: string) =>
    request<{ claimed: number }>("POST", "/history/claim", { anonymous_id }),

  matchExercises: (names: string[]) =>
    request<Record<string, ExerciseMatch | null>>("POST", "/exercises/match", { names }),
};
