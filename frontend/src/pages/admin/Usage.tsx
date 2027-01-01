import { useState } from "react";
import { formatSeconds } from "../../lib/workout";
import { admin, type Metric, type Point, type Summary } from "./api";
import { formatDay } from "./format";
import { Choice, Load } from "./parts";
import { useLoad } from "./useLoad";

const METRICS: [Metric, string][] = [
  ["attempts", "Runs"],
  ["workouts", "Shared workouts"],
  ["signups", "Signups"],
];

export default function Usage() {
  const summary = useLoad("summary", admin.summary);
  const [metric, setMetric] = useState<Metric>("attempts");
  const [days, setDays] = useState("30");
  const series = useLoad(`${metric}|${days}`, () => admin.timeseries(metric, Number(days)));
  const name = METRICS.find(([key]) => key === metric)![1];

  return (
    <>
      <section className="mt-8">
        <h2 className="mb-2 text-2xl">Totals</h2>
        <Load of={summary}>{(data) => <Totals data={data} />}</Load>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-2xl">Over time</h2>
        <div className="mb-4 flex flex-wrap gap-3">
          <Choice label="Metric" options={METRICS} value={metric} onChange={setMetric} />
          <Choice
            label="Range"
            options={[
              ["7", "7 days"],
              ["30", "30 days"],
              ["90", "90 days"],
              ["365", "1 year"],
            ]}
            value={days}
            onChange={setDays}
          />
        </div>
        <Load of={series}>{(points) => <Columns name={name} points={points} />}</Load>
      </section>

      {summary.data && <Behaviour data={summary.data} />}
    </>
  );
}

function Totals({ data }: { data: Summary }) {
  const rows = [
    ["Shared workouts", data.volume.workouts],
    ["Accounts", data.volume.users],
    ["Runs", data.volume.attempts],
  ] as const;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-right">
          <thead className="text-soft">
            <tr>
              <td />
              <th className="py-2 pl-3">7 days</th>
              <th className="py-2 pl-3">30 days</th>
              <th className="py-2 pl-3">All time</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-line">
            {rows.map(([label, volume]) => (
              <tr key={label}>
                <th scope="row" className="py-3 text-left">
                  {label}
                </th>
                <td className="num pl-3 text-2xl">{volume.last_7d}</td>
                <td className="num pl-3 text-2xl">{volume.last_30d}</td>
                <td className="num pl-3 text-3xl">{volume.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-lg">
        {data.completion_rate === null
          ? "No runs yet, so there is no completion rate."
          : `${Math.round(data.completion_rate * 100)}% of all runs were finished.`}
      </p>
    </>
  );
}

function Columns({ name, points }: { name: string; points: Point[] }) {
  const total = points.reduce((sum, p) => sum + p.count, 0);
  const max = Math.max(0, ...points.map((p) => p.count));
  if (!total) return <p className="text-lg">Nothing in this period. Try a longer range.</p>;
  return (
    <figure>
      <svg
        viewBox={`0 0 ${points.length} 100`}
        preserveAspectRatio="none"
        className="h-44 w-full border-b-2 border-line fill-work"
        role="img"
        aria-label={`${name} per day: ${total} in total, at most ${max} in one day`}
      >
        {points.map((p, i) => (
          <rect
            key={p.date}
            x={i + 0.1}
            width={0.8}
            y={100 - (p.count / max) * 100}
            height={(p.count / max) * 100}
          >
            <title>{`${formatDay(p.date)}: ${p.count}`}</title>
          </rect>
        ))}
      </svg>
      <div className="flex justify-between text-base text-soft">
        <span>{formatDay(points[0].date)}</span>
        <span>{formatDay(points[points.length - 1].date)}</span>
      </div>
      <figcaption className="mt-1">
        {total} in total, busiest day {max}. Days are in UTC.
      </figcaption>
    </figure>
  );
}

function Behaviour({ data }: { data: Summary }) {
  const { progress_distribution: progress, duration_comparison: pace, audience } = data;
  const max = Math.max(0, ...progress.map((b) => b.count));
  const people = [
    ["Runs by signed-in people", audience.authenticated_attempts],
    ["Runs by guests", audience.guest_attempts],
    ["Guests who ran more than once", audience.returning_guests],
    ["Runs of shared workouts", audience.saved_attempts],
    ["Runs straight from the editor, never shared", audience.ad_hoc_attempts],
  ] as const;

  return (
    <>
      <section className="mt-10">
        <h2 className="text-2xl">How far people get</h2>
        <p className="mt-1 mb-3 text-soft">Runs by share of the workout completed.</p>
        {!max ? (
          <p className="text-lg">No runs to chart yet.</p>
        ) : (
          <ul aria-label="Runs by share of the workout completed">
            {progress.map((b) => (
              <li key={b.bucket} className="flex items-center gap-3 py-0.5">
                <span className="w-20 shrink-0 text-base">{b.bucket}</span>
                <span className="flex-1" aria-hidden>
                  <span
                    className="block h-4 rounded-r bg-work"
                    style={{ width: `${(b.count / max) * 100}%` }}
                  />
                </span>
                <span className="num w-12 shrink-0 text-right text-xl">{b.count}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="mb-2 text-2xl">Planned and actual time</h2>
        {!pace.sample_count ? (
          <p className="text-lg">No runs have both a planned and an actual time yet.</p>
        ) : (
          <p className="text-lg">
            On average, planned {formatSeconds(pace.avg_expected_seconds ?? 0)} and took{" "}
            {formatSeconds(pace.avg_actual_seconds ?? 0)}. Runs take{" "}
            {Math.round((pace.avg_ratio ?? 1) * 100)}% of the planned time, across{" "}
            {pace.sample_count} {pace.sample_count === 1 ? "run" : "runs"}.
          </p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="mb-2 text-2xl">Audience</h2>
        <dl className="divide-y-2 divide-line">
          {people.map(([label, count]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-3">
              <dt>{label}</dt>
              <dd className="num text-3xl">{count}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
