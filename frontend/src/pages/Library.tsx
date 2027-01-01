import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, ApiError, type SavedWorkout } from "../lib/api";
import { requireSignIn, useUser } from "../lib/auth";
import { expand, formatTotal } from "../lib/workout";
import { Ribbon } from "../ui/Ribbon";

export default function Library() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  const scope =
    params.get("tab") === "community" || (!user && params.get("tab") !== "mine")
      ? "community"
      : "mine";
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("popular");
  const query = `${scope}|${q.trim()}|${scope === "community" ? sort : "recent"}|${user?.id ?? ""}`;
  const [result, setResult] = useState<{
    query: string;
    workouts: SavedWorkout[];
    more: boolean;
    page: number;
  } | null>(null);
  const [error, setError] = useState("");
  const locked = scope === "mine" && !user;

  const load = async (page: number, signal?: AbortSignal) => {
    const [, text, order] = query.split("|");
    try {
      const data = await api.listWorkouts({ scope, q: text, sort: order, page }, signal);
      setError("");
      setResult((old) => ({
        query,
        page,
        more: data.has_more,
        workouts: page > 1 && old ? [...old.workouts, ...data.workouts] : data.workouts,
      }));
    } catch (e) {
      if (e instanceof ApiError) setError(e.message);
    }
  };

  useEffect(() => {
    if (locked) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(1, controller.signal), q ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `query` is everything load() depends on
  }, [query, locked]);

  const workouts = result?.query.startsWith(`${scope}|`) ? result.workouts : null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-4xl">Library</h1>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-full bg-sheet p-1">
          {(["mine", "community"] as const).map((tab) => (
            <button
              key={tab}
              aria-pressed={scope === tab}
              className={`min-h-10 rounded-full px-4 font-bold ${scope === tab ? "bg-ink text-board" : ""}`}
              onClick={() => setParams({ tab }, { replace: true })}
            >
              {tab === "mine" ? "My workouts" : "Community"}
            </button>
          ))}
        </div>
        {!locked && (
          <input
            className="field max-w-64 flex-1"
            type="search"
            placeholder="Search by name"
            aria-label="Search by name"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        )}
        {scope === "community" && (
          <select
            className="field w-auto!"
            aria-label="Order"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="popular">Most run</option>
            <option value="recent">Newest</option>
          </select>
        )}
      </div>

      {locked ? (
        <div className="mt-10">
          <p className="mb-4 text-lg">
            Sign in to save workouts and get back to them on any device.
          </p>
          <button
            className="btn btn-main"
            onClick={() => void requireSignIn("Sign in to see your workouts")}
          >
            Sign in
          </button>
        </div>
      ) : error ? (
        <div className="mt-10" role="alert">
          <p className="mb-4 font-semibold text-danger">{error}</p>
          <button className="btn btn-line" onClick={() => void load(1)}>
            Try again
          </button>
        </div>
      ) : !workouts ? (
        <p className="mt-10 text-soft" role="status">
          Loading
        </p>
      ) : workouts.length === 0 ? (
        <p className="mt-10 text-lg">
          {q.trim() ? (
            "Nothing matches that name."
          ) : scope === "mine" ? (
            <>
              Nothing saved yet.{" "}
              <Link className="link font-bold" to="/">
                Build a workout
              </Link>{" "}
              and press Save.
            </>
          ) : (
            "Nobody has shared a workout yet."
          )}
        </p>
      ) : (
        <>
          <ul className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {workouts.map((w) => {
              const steps = expand(w.exercises);
              return (
                <li key={w.id}>
                  <Link to={`/w/${w.id}`} className="group block">
                    <span className="flex items-baseline justify-between gap-3 pb-1.5">
                      <span className="min-w-0 truncate text-lg font-bold group-hover:underline">
                        {w.name}
                      </span>
                      <span className="shrink-0 text-soft">{formatTotal(steps)}</span>
                    </span>
                    <Ribbon steps={steps} height={14} />
                    <span className="mt-1 block text-base text-soft">
                      {w.runs ? `Run ${w.runs} ${w.runs === 1 ? "time" : "times"}` : "Not run yet"}
                      {scope === "mine" && w.visibility === "link" ? ", shared by link" : ""}
                      {scope === "mine" && w.visibility === "public" ? ", in Community" : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {result?.more && (
            <button className="btn btn-line mt-8" onClick={() => void load(result.page + 1)}>
              Show more
            </button>
          )}
        </>
      )}
    </div>
  );
}
