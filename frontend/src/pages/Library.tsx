import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, ApiError, type SavedWorkout } from "../lib/api";
import { requireSignIn, useUser } from "../lib/auth";
import { expand, summary } from "../lib/workout";
import { Bar, Loading, Page, Resting } from "../ui/Page";
import { Ribbon } from "../ui/Ribbon";
import { Total } from "../ui/Totals";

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
    <Page width="max-w-none">
      <h1 className="display text-5xl sm:text-6xl">Library</h1>
      <div className="mt-5 flex rounded-full bg-sheet p-1 sm:w-fit">
        {(["mine", "community"] as const).map((tab) => (
          <button
            key={tab}
            aria-pressed={scope === tab}
            className={`min-h-10 flex-1 rounded-full px-4 font-bold sm:flex-none ${scope === tab ? "bg-ink text-board" : ""}`}
            onClick={() => setParams({ tab }, { replace: true })}
          >
            {tab === "mine" ? "My workouts" : "Community"}
          </button>
        ))}
      </div>
      {!locked && (
        <div className="mt-3 flex gap-2 sm:max-w-lg">
          <input
            className="field min-w-0 flex-1"
            type="search"
            placeholder="Search by name"
            aria-label="Search by name"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {scope === "community" && (
            <select
              className="field w-auto! shrink-0"
              aria-label="Order"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="popular">Most run</option>
              <option value="recent">Newest</option>
            </select>
          )}
        </div>
      )}

      {locked ? (
        <Resting>
          <p className="mb-4 text-lg">
            Sign in to save workouts and get back to them on any device.
          </p>
          <button
            className="btn btn-main"
            onClick={() => void requireSignIn("Sign in to see your workouts")}
          >
            Sign in
          </button>
        </Resting>
      ) : error ? (
        <div className="mt-10" role="alert">
          <p className="mb-4 font-semibold text-danger">{error}</p>
          <button className="btn btn-line" onClick={() => void load(1)}>
            Try again
          </button>
        </div>
      ) : !workouts ? (
        <Loading>
          <div className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i}>
                <Bar className="mb-2 h-6 w-1/2" />
                <Bar className="h-3.5 w-full" />
                <Bar className="mt-2 h-4 w-3/4" />
              </div>
            ))}
          </div>
        </Loading>
      ) : workouts.length === 0 ? (
        <Resting>
          <p className="text-lg">
            {q.trim()
              ? "Nothing matches that name."
              : scope === "mine"
                ? "Nothing saved yet. Build a workout and press Save."
                : "Nobody has shared a workout yet."}
          </p>
          {!q.trim() && scope === "mine" && (
            <Link className="btn btn-main mt-4" to="/">
              Build a workout
            </Link>
          )}
        </Resting>
      ) : (
        <>
          <ul className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {workouts.map((w) => {
              const steps = expand(w.exercises);
              const contents = summary(w.exercises);
              const shared =
                scope !== "mine" || w.visibility === "private"
                  ? ""
                  : w.visibility === "link"
                    ? "shared by link"
                    : "in Community";
              const status = [
                w.runs ? `Run ${w.runs} ${w.runs === 1 ? "time" : "times"}` : "",
                shared,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <li key={w.id} className="min-w-0">
                  <Link to={`/w/${w.id}`} className="group block">
                    <span className="flex items-baseline justify-between gap-3 pb-1.5">
                      <span className="min-w-0 truncate text-lg font-bold group-hover:underline">
                        {w.name}
                      </span>
                      <Total steps={steps} className="text-2xl" />
                    </span>
                    <Ribbon steps={steps} height={14} />
                    {contents && <span className="mt-1 block text-base">{contents}</span>}
                    {status && (
                      <span className="block text-base text-soft">
                        {status.charAt(0).toUpperCase() + status.slice(1)}
                      </span>
                    )}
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
    </Page>
  );
}
