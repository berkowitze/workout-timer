import { formatAmount, stepName, type Exercise } from "../lib/workout";

const TONE = { timed: "text-work", rest: "text-rest", numeric: "text-reps" } as const;

/** A workout to read, not edit. */
export function StepList({ exercises }: { exercises: Exercise[] }) {
  return (
    <ul>
      {exercises.map((ex, i) =>
        ex.type === "loop" ? (
          <li key={i} className="my-2 border-l-4 border-ink pl-4">
            <p className="py-1 font-bold">{ex.rounds === 1 ? "1 round" : `${ex.rounds} rounds`}</p>
            <StepList exercises={ex.exercises} />
          </li>
        ) : (
          <li key={i} className="flex items-baseline gap-4 py-1.5">
            <span className={`num w-20 shrink-0 text-right text-3xl ${TONE[ex.type]}`}>
              {formatAmount(ex)}
            </span>
            <span className={ex.type === "rest" ? "text-soft" : "font-semibold"}>
              {stepName(ex)}
              {"instruction" in ex && ex.instruction && (
                <span className="block font-normal whitespace-pre-line text-soft">
                  {ex.instruction}
                </span>
              )}
            </span>
          </li>
        )
      )}
    </ul>
  );
}
