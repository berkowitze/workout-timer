import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, ApiError, type HistoryRun } from "../lib/api";
import { requireSignIn, useUser } from "../lib/auth";
import { stats } from "../lib/stats";
import { expand, formatClock } from "../lib/workout";
import { begin } from "../timer/session";
import { Ribbon } from "../ui/Ribbon";

const when = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default function History() {
  const user = useUser();
  const navigate = useNavigate();
  const [runs, setRuns] = useState<HistoryRun[] | null>(null);
  const [error, setError] = useState("");
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let current = true;
    api.history().then(
      (data) => {
        if (!current) return;
        setRuns(data.runs);
        setError("");
      },
      (e) => current && setError(e instanceof ApiError ? e.message : "That didn't load.")
    );
    return () => {
      current = false;
    };
  }, [userId]);

  const summary = stats(runs ?? []);
  const line = [
    `${summary.week} ${summary.week === 1 ? "workout" : "workouts"} this week`,
    summary.weekSeconds >= 60 ? `${Math.round(summary.weekSeconds / 60)} minutes of work` : "",
    summary.streak > 1 ? `${summary.streak} days in a row` : "",
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-4xl">History</h1>
      {!user ? (
        <div className="mt-6">
          <p className="mb-4 text-lg">
            Sign in to keep a record of every workout. Ones you've done in this browser come with
            you.
          </p>
          <button
            className="btn btn-main"
            onClick={() => void requireSignIn("Sign in to keep your history")}
          >
            Sign in
          </button>
        </div>
      ) : error ? (
        <p role="alert" className="mt-6 font-semibold text-danger">
          {error}
        </p>
      ) : !runs ? (
        <p role="status" className="mt-6 text-soft">
          Loading
        </p>
      ) : runs.length === 0 ? (
        <p className="mt-6 text-lg">No workouts yet. Start one and it will show up here.</p>
      ) : (
        <>
          <p className="mt-2 text-lg">{line.join(", ")}.</p>
          <ul className="mt-6 divide-y-2 divide-line">
            {runs.map((run) => {
              const finished = run.status === "completed";
              return (
                <li key={run.id} className="flex items-center gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-bold">{run.name || "Workout"}</p>
                    <p className="mb-2 text-soft">
                      {when.format(new Date(run.started_at))}.{" "}
                      {finished
                        ? "Finished"
                        : `Stopped at step ${Math.min(run.exercises_completed + 1, run.total_exercises)} of ${run.total_exercises}`}
                      {run.duration_seconds ? `, ${formatClock(run.duration_seconds)}` : ""}
                    </p>
                    <Ribbon steps={expand(run.exercises)} height={8} />
                  </div>
                  <button
                    className="btn btn-line"
                    onClick={() =>
                      begin({
                        name: run.name || "Workout",
                        exercises: run.exercises,
                        workoutId: run.workout_id,
                      }) && void navigate("/run")
                    }
                  >
                    Repeat
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
