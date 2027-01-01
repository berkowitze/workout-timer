import { expect, test } from "vitest";
import { blockSeconds } from "./orb";

test("a block is one second up to a minute", () => {
  for (const length of [1, 20, 45, 60]) expect(blockSeconds(length)).toBe(1);
});

test("longer steps use bigger blocks, never more than 60", () => {
  expect(blockSeconds(75)).toBe(2);
  expect(blockSeconds(600)).toBe(10);
  for (const length of [61, 300, 3600, 86_400, 300_000])
    expect(length / blockSeconds(length)).toBeLessThanOrEqual(60);
});
