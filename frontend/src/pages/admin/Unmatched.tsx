import { useState } from "react";
import { toast } from "../../ui/toast";
import { admin, type Exercise, type Term } from "./api";
import ExerciseForm from "./ExerciseForm";
import { formatDate } from "./format";
import { Choice, Load } from "./parts";
import { useLoad } from "./useLoad";

export default function Unmatched({
  exercises,
  onChange,
}: {
  exercises?: Exercise[];
  onChange: () => void;
}) {
  const [view, setView] = useState<"open" | "resolved">("open");
  const terms = useLoad(view, () => admin.unmatched(view === "resolved"));
  const [mapping, setMapping] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [creating, setCreating] = useState<Term | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const startMapping = (id: string | null) => {
    setMapping(id);
    setTarget("");
    setError("");
  };

  const resolved = (message: string) => {
    toast(message);
    terms.reload();
    onChange();
  };

  const mapTo = async (term: Term) => {
    setBusy(true);
    setError("");
    try {
      const exercise = await admin.resolve(term.id, { action: "alias", exercise_id: target });
      startMapping(null);
      resolved(`Added "${term.raw_name}" as an alias of ${exercise.name}`);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <section className="mt-10">
      <h2 className="text-2xl">Unmatched terms</h2>
      <p className="mt-1 mb-3 text-soft">
        Exercise names the matcher didn't recognise, most frequent first.
      </p>
      <Choice
        label="Which terms"
        options={[
          ["open", "To review"],
          ["resolved", "Resolved"],
        ]}
        value={view}
        onChange={(next) => {
          setView(next);
          startMapping(null);
        }}
      />
      <Load of={terms}>
        {(rows) =>
          !rows.length ? (
            <p className="mt-4 text-lg">
              {view === "open" ? "Nothing to review." : "Nothing resolved yet."}
            </p>
          ) : (
            <ul className="mt-3 max-h-[60dvh] divide-y-2 divide-line overflow-auto">
              {rows.map((term) => (
                <li
                  key={term.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold break-words">{term.raw_name}</p>
                    <p className="text-base text-soft">
                      Seen {term.seen_count} {term.seen_count === 1 ? "time" : "times"}, last on{" "}
                      {formatDate(term.last_seen_at)}
                    </p>
                  </div>
                  {view === "resolved" ? null : mapping !== term.id ? (
                    <div className="flex flex-wrap gap-2">
                      <button className="btn btn-line" onClick={() => startMapping(term.id)}>
                        Add as alias
                      </button>
                      <button className="btn btn-line" onClick={() => setCreating(term)}>
                        Create new
                      </button>
                    </div>
                  ) : (
                    <div className="flex w-full flex-wrap items-center gap-2">
                      <select
                        className="field max-w-72 flex-1"
                        aria-label={`Exercise that "${term.raw_name}" is another name for`}
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                      >
                        <option value="">
                          {exercises ? "Choose an exercise" : "Exercises not loaded"}
                        </option>
                        {exercises?.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                      <button
                        className="btn btn-main"
                        disabled={!target || busy}
                        onClick={() => void mapTo(term)}
                      >
                        Confirm
                      </button>
                      <button className="btn" onClick={() => startMapping(null)}>
                        Cancel
                      </button>
                      {error && (
                        <p role="alert" className="w-full font-semibold text-danger">
                          {error}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Load>
      {creating && (
        <ExerciseForm
          title="Create exercise"
          initial={{ name: creating.raw_name }}
          onClose={() => setCreating(null)}
          onSave={async (input) => {
            await admin.resolve(creating.id, { ...input, action: "create" });
            resolved(`Created ${input.name}`);
          }}
        />
      )}
    </section>
  );
}
