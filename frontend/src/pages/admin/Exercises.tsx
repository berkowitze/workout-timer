import { useState } from "react";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toast";
import { admin, type Exercise } from "./api";
import ExerciseForm from "./ExerciseForm";
import { Load } from "./parts";
import Unmatched from "./Unmatched";
import { useLoad } from "./useLoad";

export default function Exercises() {
  const exercises = useLoad("exercises", admin.exercises);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Exercise | "new" | null>(null);
  const [deleting, setDeleting] = useState<Exercise | null>(null);
  const needle = search.trim().toLowerCase();

  return (
    <>
      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl">Exercise library</h2>
          <button className="btn btn-main" onClick={() => setEditing("new")}>
            Add exercise
          </button>
        </div>
        <label className="block font-bold">
          Search by name or alias
          <input
            className="field mt-1 font-normal"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Load of={exercises}>
          {(all) => {
            const rows = all.filter((x) =>
              [x.name, ...x.aliases].some((n) => n.toLowerCase().includes(needle))
            );
            if (!rows.length)
              return (
                <p className="mt-4 text-lg">
                  {all.length
                    ? "No exercise matches that search."
                    : "The library is empty. Add an exercise."}
                </p>
              );
            return (
              <div className="mt-3 max-h-[60dvh] overflow-auto">
                <table className="w-full min-w-xl text-left">
                  <thead className="text-soft">
                    <tr>
                      <th className="py-2">Name</th>
                      <th className="py-2 pl-3">Aliases</th>
                      <th className="py-2 pl-3">Equipment</th>
                      <td />
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-line">
                    {rows.map((x) => (
                      <tr key={x.id}>
                        <th scope="row" className="py-2">
                          {x.name}
                        </th>
                        <td className="max-w-56 py-2 pl-3 text-soft">
                          {x.aliases.join(", ") || "None"}
                        </td>
                        <td className="py-2 pl-3">{x.needs_equipment ? "Needed" : "Not needed"}</td>
                        <td className="py-2 pl-3 text-right whitespace-nowrap">
                          <button
                            className="btn px-3!"
                            aria-label={`Edit ${x.name}`}
                            onClick={() => setEditing(x)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn px-3! text-danger"
                            aria-label={`Delete ${x.name}`}
                            onClick={() => setDeleting(x)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }}
        </Load>
      </section>

      <Unmatched exercises={exercises.data} onChange={exercises.reload} />

      {editing && (
        <ExerciseForm
          title={editing === "new" ? "Add exercise" : `Edit ${editing.name}`}
          initial={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (editing === "new") await admin.createExercise(input);
            else await admin.updateExercise(editing.id, input);
            toast(`Saved ${input.name}`);
            exercises.reload();
          }}
        />
      )}
      {deleting && (
        <ConfirmDelete
          exercise={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={exercises.reload}
        />
      )}
    </>
  );
}

function ConfirmDelete({
  exercise,
  onClose,
  onDeleted,
}: {
  exercise: Exercise;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await admin.deleteExercise(exercise.id);
      onClose();
      toast(`Deleted ${exercise.name}`);
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Delete ${exercise.name}?`} onClose={onClose}>
      <p>This removes it and its aliases from the library. It can't be undone.</p>
      {error && (
        <p role="alert" className="mt-3 font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button className="btn btn-line" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-line text-danger" disabled={busy} onClick={() => void remove()}>
          {error ? "Try again" : "Delete exercise"}
        </button>
      </div>
    </Dialog>
  );
}
