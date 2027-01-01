import { useState } from "react";
import { formatSeconds } from "../../lib/workout";
import { Dialog } from "../../ui/Dialog";
import { admin, type Sort, type WorkoutRow } from "./api";
import { formatDate, formatMoment } from "./format";
import { Choice, Load } from "./parts";
import { useLoad } from "./useLoad";

export default function Workouts() {
  const [sort, setSort] = useState<Sort>("popularity");
  const [open, setOpen] = useState<WorkoutRow | null>(null);
  const workouts = useLoad(sort, () => admin.workouts(sort));

  return (
    <section className="mt-10">
      <h2 className="mb-1 text-2xl">Shared workouts</h2>
      <p className="mb-3 text-soft">Up to 50. Choose a name to see its runs.</p>
      <Choice
        label="Sort"
        options={[
          ["popularity", "Most run"],
          ["recent", "Newest"],
        ]}
        value={sort}
        onChange={setSort}
      />
      <Load of={workouts}>
        {(rows) =>
          !rows.length ? (
            <p className="mt-4 text-lg">Nobody has shared a workout yet.</p>
          ) : (
            <div className="mt-3 max-h-[60dvh] overflow-auto">
              <table className="w-full text-left">
                <thead className="text-soft">
                  <tr>
                    <th className="py-2">Name</th>
                    <th className="py-2 pl-4 text-right">Runs</th>
                    <th className="py-2 pl-4 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-line">
                  {rows.map((w) => (
                    <tr key={w.id}>
                      <td>
                        <button
                          className="link min-h-12 min-w-32 text-left font-bold"
                          onClick={() => setOpen(w)}
                        >
                          {w.name}
                        </button>
                      </td>
                      <td className="num pl-4 text-right text-2xl">{w.attempt_count}</td>
                      <td className="pl-4 text-right whitespace-nowrap">
                        {formatDate(w.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Load>
      {open && <Attempts workout={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Attempts({ workout, onClose }: { workout: WorkoutRow; onClose: () => void }) {
  const attempts = useLoad(workout.id, () => admin.attempts(workout.id));
  return (
    <Dialog title={workout.name} onClose={onClose} wide>
      <Load of={attempts}>
        {(rows) =>
          !rows.length ? (
            <p>Nobody has run this workout yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left whitespace-nowrap">
                <thead className="text-soft">
                  <tr>
                    {["Who", "Status", "Steps done", "Time", "Started"].map((heading) => (
                      <th key={heading} className="py-2 pr-4">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-line">
                  {rows.map((a) => (
                    <tr key={a.id} className="[&>td]:py-3 [&>td]:pr-4">
                      <td>{a.user_email ?? `Guest ${a.anonymous_id?.slice(0, 8) ?? ""}`}</td>
                      <td
                        className={`capitalize ${a.status === "completed" ? "font-bold text-rest" : ""}`}
                      >
                        {a.status}
                      </td>
                      <td>
                        {a.exercises_completed} of {a.total_exercises}
                      </td>
                      <td>
                        {a.duration_seconds === null
                          ? "Not recorded"
                          : formatSeconds(a.duration_seconds)}
                      </td>
                      <td>{formatMoment(a.started_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Load>
    </Dialog>
  );
}
