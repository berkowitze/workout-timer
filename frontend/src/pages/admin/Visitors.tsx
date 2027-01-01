import { useState } from "react";
import { admin, type SourceRow, type Visits } from "./api";
import { Choice, Load } from "./parts";
import { useLoad } from "./useLoad";

const COLUMNS: [keyof Omit<SourceRow, "source">, string][] = [
  ["people", "People"],
  ["built", "Built from text"],
  ["started", "Started a timer"],
  ["finished", "Finished one"],
  ["signed_up", "Signed up"],
  ["came_back", "Back after a week"],
];
const NAMES: Record<string, string> = {
  direct: "Direct or unknown",
  "shared-link": "A shared workout",
};

export default function Visitors() {
  const [days, setDays] = useState("30");
  const visits = useLoad(days, () => admin.visits(Number(days)));
  return (
    <section className="mt-8">
      <h2 className="text-2xl">New people</h2>
      <p className="mt-1 mb-3 text-soft">
        Everyone who first came in this period, by how they arrived, and what they've done since.
        Leaves out admins, and browsers that ask not to be tracked.
      </p>
      <Choice
        label="Period"
        options={[
          ["7", "7 days"],
          ["30", "30 days"],
          ["90", "90 days"],
        ]}
        value={days}
        onChange={setDays}
      />
      <Load of={visits}>{(data) => <Report data={data} />}</Load>
    </section>
  );
}

function Report({ data: { sources, links } }: { data: Visits }) {
  const total = (key: keyof Omit<SourceRow, "source">) =>
    sources.reduce((sum, row) => sum + row[key], 0);
  return (
    <>
      {sources.length === 0 ? (
        <p className="mt-4 text-lg">Nobody new in this period yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-xl text-right">
            <thead className="align-bottom text-soft">
              <tr>
                <td />
                {COLUMNS.map(([key, label]) => (
                  <th key={key} className="py-2 pl-3">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-line">
              <tr>
                <th scope="row" className="py-3 text-left">
                  Everyone
                </th>
                {COLUMNS.map(([key]) => (
                  <td key={key} className="num pl-3 text-3xl">
                    {total(key)}
                  </td>
                ))}
              </tr>
              {sources.map((row) => (
                <tr key={row.source}>
                  <th scope="row" className="py-3 text-left font-normal break-words">
                    {NAMES[row.source] ?? row.source}
                  </th>
                  {COLUMNS.map(([key]) => (
                    <td key={key} className="num pl-3 text-2xl">
                      {row[key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 className="mt-8 mb-1 text-xl">Shared links</h3>
      <dl className="divide-y-2 divide-line">
        {(
          [
            ["Workouts made in this period and shared", links.shared],
            ["Links opened by someone else", links.opened],
            ["Timers started from them", links.started],
          ] as const
        ).map(([label, count]) => (
          <div key={label} className="flex items-center justify-between gap-4 py-3">
            <dt>{label}</dt>
            <dd className="num text-3xl">{count}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
