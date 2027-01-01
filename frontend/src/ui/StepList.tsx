import { moveFor } from "../lib/moves";
import { splitAmount, stepName, type Exercise } from "../lib/workout";
import { Buddy, BuddyAsleep } from "./Buddy";
import { StepTile } from "./StepTile";

const TONE = { timed: "text-work", numeric: "text-reps" } as const;

/** A workout to read, not edit. */
export function StepList({ exercises }: { exercises: Exercise[] }) {
  return (
    <ul className="flex flex-col gap-[3px]">
      {exercises.map((ex, i) =>
        ex.type === "loop" ? (
          <li key={i} className="not-first:pt-2">
            <p className="flex min-h-9 items-center gap-2 font-bold">
              <span className="num flex min-h-9 min-w-14 items-center justify-center rounded-[4px] rounded-bl-none bg-ink px-3 text-3xl text-board">
                {ex.rounds}
              </span>
              {ex.rounds === 1 ? "round" : "rounds"}
            </p>
            {/* Border and padding make the editor's indent. */}
            <div className="border-l-6 border-ink pt-[3px] pl-4">
              <StepList exercises={ex.exercises} />
            </div>
          </li>
        ) : (
          <li key={i} className="flex gap-2 sm:gap-3">
            <StepTile exercise={ex} />
            {ex.type === "rest" ? (
              <BuddyAsleep className="mx-1 size-8 self-center text-rest" />
            ) : (
              <Buddy move={moveFor(ex.name)} className={`size-10 self-center ${TONE[ex.type]}`} />
            )}
            <span className="min-w-0 self-center break-words">
              <span
                className={`block ${ex.type === "rest" ? "text-soft" : "py-0.5 font-semibold"}`}
              >
                {stepName(ex)}
              </span>
              {splitAmount(ex).unit && (
                <span className="block text-base text-soft">{splitAmount(ex).unit}</span>
              )}
              {"instruction" in ex && ex.instruction && (
                <span className="block text-base whitespace-pre-line text-soft">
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
