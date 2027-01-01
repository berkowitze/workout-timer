import { memo } from "react";
import { stepSeconds, type Step } from "../lib/workout";

const TONE = {
  timed: "var(--work-fill)",
  rest: "var(--rest-fill)",
  numeric: "var(--reps-fill)",
} as const;

/** The shape of a workout: every step, as wide as it is long. `at` dims what is done. */
export const Ribbon = memo(function Ribbon({
  steps,
  at,
  height = 10,
  mono = false,
}: {
  steps: Step[];
  at?: number;
  height?: number;
  mono?: boolean;
}) {
  const gap = steps.length > 120 ? 0 : steps.length > 50 ? 1 : 2;
  return (
    <div aria-hidden className="flex w-full overflow-hidden rounded-[4px]" style={{ gap, height }}>
      {steps.map(({ exercise }, i) => (
        <span
          key={i}
          style={{
            flex: `${stepSeconds(exercise)} 1 0`,
            background: mono ? "currentColor" : TONE[exercise.type],
            opacity: mono
              ? at !== undefined && i < at
                ? 1
                : i === at
                  ? 0.75
                  : exercise.type === "rest"
                    ? 0.18
                    : 0.35
              : 1,
          }}
        />
      ))}
    </div>
  );
});
