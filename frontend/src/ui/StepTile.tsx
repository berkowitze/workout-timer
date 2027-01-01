import { splitAmount, type Leaf } from "../lib/workout";

const FILL = { timed: "bg-work-fill", rest: "bg-rest-fill", numeric: "bg-reps-fill" } as const;

/** A solid block of time. Stacked, they are the ribbon stood on end. */
export function StepTile({ exercise }: { exercise: Leaf }) {
  const { amount } = splitAmount(exercise);
  const rest = exercise.type === "rest";
  // The numerals are narrow, but "1:05:00" still has to fit on one line.
  const size = Math.min(rest ? 1.35 : 1.9, 10.5 / amount.length);
  return (
    <span
      className={`num flex w-20 shrink-0 items-center justify-center self-stretch rounded-[4px] whitespace-nowrap text-white ${rest ? "min-h-9" : "min-h-14"} ${FILL[exercise.type]}`}
      style={{ fontSize: `${size}rem` }}
    >
      {amount}
    </span>
  );
}
