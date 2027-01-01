import { expect, it } from "vitest";
import { shouldReport } from "./crashes";

it("reports our crashes and not other people's", () => {
  expect(shouldReport({ name: "TypeError", message: "x is undefined", stack: "at run" })).toBe(
    true
  );
  for (const error of [
    { message: "Script error." },
    { message: "" },
    { name: "AbortError", message: "The user aborted a request." },
    { message: "ResizeObserver loop completed with undelivered notifications." },
    { message: "Failed to fetch dynamically imported module: https://x/assets/a.js" },
    { message: "x is undefined", stack: "at chrome-extension://abc/content.js:1:1" },
  ])
    expect([error.message, shouldReport(error)]).toEqual([error.message, false]);
});
