import type { ReactNode } from "react";
import type { Loaded } from "./useLoad";

export function Load<T>({ of, children }: { of: Loaded<T>; children: (data: T) => ReactNode }) {
  if (of.error)
    return (
      <div role="alert" className="py-4">
        <p className="mb-3 font-semibold text-danger">{of.error}</p>
        <button className="btn btn-line" onClick={of.reload}>
          Try again
        </button>
      </div>
    );
  if (of.data === undefined)
    return (
      <p role="status" className="py-4 text-soft">
        Loading
      </p>
    );
  return children(of.data);
}

export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit max-w-full flex-wrap rounded-3xl bg-sheet p-1"
    >
      {options.map(([key, text]) => (
        <button
          key={key}
          aria-pressed={value === key}
          className={`min-h-11 min-w-11 rounded-full px-3 font-bold sm:px-4 ${value === key ? "bg-ink text-board" : ""}`}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
