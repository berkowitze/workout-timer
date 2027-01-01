import { expect, test } from "vitest";
import { blockSeconds, tankLevel } from "./orb";

test("a block is one second up to a minute", () => {
  for (const length of [1, 20, 45, 60]) expect(blockSeconds(length)).toBe(1);
});

test("longer steps use bigger blocks, never more than 60", () => {
  expect(blockSeconds(75)).toBe(2);
  expect(blockSeconds(600)).toBe(10);
  for (const length of [61, 300, 3600, 86_400, 300_000])
    expect(length / blockSeconds(length)).toBeLessThanOrEqual(60);
});

test("the tank looks full at the start, then tells the truth, and never rises", () => {
  for (const length of [5_000, 20_000, 45_000, 600_000]) {
    expect(tankLevel(length * 0.9, length)).toBeGreaterThan(0.89);
    expect(tankLevel(length - Math.min(1000, length * 0.1), length)).toBe(1);
    expect(tankLevel(length / 2, length)).toBeCloseTo(0.5);
    expect(tankLevel(0, length)).toBe(0);
    let last = 1;
    for (let left = length; left >= 0; left -= length / 500) {
      const level = tankLevel(left, length);
      expect(level).toBeLessThanOrEqual(last + 1e-9);
      last = level;
    }
  }
});
