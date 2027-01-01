import { expect, it } from "vitest";
import { arrival } from "./visits";

const SITE = "https://countdown.fit";

it("says nothing when there is nothing to say", () => {
  expect(arrival(`${SITE}/`, "")).toEqual({});
});

it("sends the name of the other site, and not which page or what was searched for", () => {
  expect(arrival(`${SITE}/`, "https://www.example.com/private/page?q=bad+knee")).toEqual({
    referrer: "www.example.com",
  });
});

it("knows a tagged link and a shared workout", () => {
  expect(arrival(`${SITE}/w/abc?from=hn`, "")).toEqual({ from: "hn", workout_id: "abc" });
  expect(arrival(`${SITE}/reset-password#secret`, "")).toEqual({});
});
