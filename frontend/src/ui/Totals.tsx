import { formatTotal, totalTime, type Step } from "../lib/workout";

/** Total time in the timer's numerals. "about" stays in the ordinary face. */
export function Total({ steps, className }: { steps: Step[]; className: string }) {
  const total = formatTotal(steps);
  const about = totalTime(steps).exact ? "" : "about ";
  return (
    <span className="shrink-0">
      {about && <span className="text-base text-soft">{about}</span>}
      <span className={`num ${className}`}>{total.slice(about.length)}</span>
    </span>
  );
}

/** The total, large, then how many steps that is. */
export function Totals({ steps }: { steps: Step[] }) {
  return (
    <p className="flex items-baseline gap-3 text-soft">
      <Total steps={steps} className="text-[1.75rem] text-ink" />
      <span>
        {steps.length} {steps.length === 1 ? "step" : "steps"}
      </span>
    </p>
  );
}
