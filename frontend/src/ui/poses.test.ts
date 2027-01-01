import { expect, test } from "vitest";
import { between, FIGURES, type Figure, type PoseName } from "./poses";

const names = Object.keys(FIGURES) as PoseName[];
const pairs = names.flatMap((a) => names.map((b) => [a, b] as const)).filter(([a, b]) => a !== b);

/** How far a point is outside the bean. Negative is inside. */
function outside({ bean: [x, y, length, thick, lean] }: Figure, [px, py]: number[]) {
  const r = (-lean * Math.PI) / 180;
  const along = (px - x) * Math.sin(r) + (py - y) * Math.cos(r);
  const across = (px - x) * Math.cos(r) - (py - y) * Math.sin(r);
  const spine = Math.max(0, Math.abs(along) - (length - thick) / 2);
  return Math.hypot(across, spine) - thick / 2;
}

test.each(names)("%s has two arms and two legs of four joints", (name) => {
  const { limbs } = FIGURES[name];
  expect(limbs).toHaveLength(4);
  for (const { joints } of limbs) {
    expect(joints).toHaveLength(4);
    expect(joints.flat().every(Number.isFinite)).toBe(true);
  }
});

test("a switch starts and ends on the poses themselves", () => {
  expect(between(FIGURES.squat, FIGURES.plank, 0)).toBe(FIGURES.squat);
  expect(between(FIGURES.squat, FIGURES.plank, 1)).toBe(FIGURES.plank);
});

test("limbs and face stay on the bean between any two poses", () => {
  for (const [a, b] of pairs) {
    const loosest = (f: Figure) => Math.max(...f.limbs.map((l) => outside(f, l.joints[0])));
    const allowed = Math.max(loosest(FIGURES[a]), loosest(FIGURES[b]), 0) + 1.7;
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const f = between(FIGURES[a], FIGURES[b], t);
      expect(loosest(f), `${a} to ${b} at ${t}`).toBeLessThan(allowed);
      expect(outside(f, f.face), `${a} to ${b} at ${t}`).toBeLessThan(0);
    }
  }
});

test("he turns the short way round", () => {
  // Plank leans 83 and down dog -145, which is 132 further on.
  expect(between(FIGURES.plank, FIGURES.downDog, 0.5).bean[4]).toBeGreaterThan(83);
});

test("a switch can start partway through another", () => {
  const partway = between(FIGURES.asleep, FIGURES.squat, 0.5);
  expect(between(partway, FIGURES.lunge, 0)).toBe(partway);
  expect(between(partway, FIGURES.lunge, 1)).toBe(FIGURES.lunge);
});
