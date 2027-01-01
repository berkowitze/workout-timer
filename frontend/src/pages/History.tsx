import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, ApiError, type HistoryRun } from "../lib/api";
import { requireSignIn, useUser } from "../lib/auth";
import { byDay, stats } from "../lib/stats";
import { expand, formatClock } from "../lib/workout";
import { begin } from "../timer/session";
import { Bar, Loading, Page, Resting } from "../ui/Page";
import { Ribbon } from "../ui/Ribbon";

const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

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
  const minutes = Math.round(summary.weekSeconds / 60);
  const figures: [number, string][] = [
    [summary.week, `${summary.week === 1 ? "workout" : "workouts"} this week`],
  ];
  if (summary.weekSeconds >= 60)
    figures.push([minutes, `${minutes === 1 ? "minute" : "minutes"} this week`]);
  if (summary.streak > 1) figures.push([summary.streak, "days in a row"]);

  return (
    <Page>
      <h1 className="display text-5xl sm:text-6xl">History</h1>
      {!user ? (
        <Resting>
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
        </Resting>
      ) : error ? (
        <p role="alert" className="mt-6 font-semibold text-danger">
          {error}
        </p>
      ) : !runs ? (
        <Loading>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mt-8">
              <Bar className="mb-2 h-6 w-2/5" />
              <Bar className="mb-3 h-4 w-3/5" />
              <Bar className="h-2 w-full" />
            </div>
          ))}
        </Loading>
      ) : runs.length === 0 ? (
        <Resting>
          <p className="mb-4 text-lg">No workouts yet. Start one and it will show up here.</p>
          <Link className="btn btn-main" to="/">
            Build a workout
          </Link>
        </Resting>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-3 gap-4">
            {figures.map(([figure, label]) => (
              <div key={label} className="flex flex-col-reverse justify-end">
                <dt className="text-base text-soft">{label}</dt>
                <dd className="num text-[2.5rem]">{figure}</dd>
              </div>
            ))}
          </dl>
          {byDay(runs).map(({ day, runs }) => (
            <section key={day} className="mt-8">
              <h2 className="text-lg">{day}</h2>
              <ul className="divide-y-2 divide-line">
                {runs.map((run) => {
                  const finished = run.status === "completed";
                  return (
                    <li key={run.id} className="flex items-center gap-4 py-4">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-lg font-bold">{run.name || "Workout"}</p>
                        <p className="mb-2 text-soft">
                          {time.format(new Date(run.started_at))}.{" "}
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
            </section>
          ))}
        </>
      )}
    </Page>
  );
}
