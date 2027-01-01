import { expect, it } from "vitest";
import { lastMove, moveFor, type Move } from "./moves";

it("finds the drawing for the ways people write exercises", () => {
  const cases: [string, Move][] = [
    ["Plank", "plank"],
    ["side planks", "sidePlank"],
    ["plank jacks", "plank"],
    ["Leg raises", "legRaise"],
    ["hanging knee raises", "legRaise"],
    ["Squats", "squat"],
    ["goblet squats", "barbellSquat"],
    ["jump squats", "boxJump"],
    ["wall sit", "wallSit"],
    ["Bulgarian split squats", "lunge"],
    ["walking lunges", "lunge"],
    ["10 push-ups", "pushUp"],
    ["pushups", "pushUp"],
    ["push press", "overheadPress"],
    ["Pull-ups", "pullUp"],
    ["lat pulldowns", "pullUp"],
    ["sit-ups", "sitUp"],
    ["crunches", "sitUp"],
    ["bicycle crunches", "bicycle"],
    ["stationary bike", "bike"],
    ["mountain climbers", "mountainClimber"],
    ["stair climber", "stepUp"],
    ["jumping jacks", "jumpingJack"],
    ["jump rope", "jumpRope"],
    ["battle ropes", "flex"],
    ["15 kettlebell swings", "kettlebell"],
    ["bench press", "benchPress"],
    ["bench dips", "dip"],
    ["Romanian deadlifts", "deadlift"],
    ["dead bugs", "deadBug"],
    ["bent over rows", "bentRow"],
    ["row", "rower"],
    ["rowing machine", "rower"],
    ["bicep curls", "curl"],
    ["tricep dips", "dip"],
    ["lateral raises", "lateralRaise"],
    ["calf raises", "calfRaise"],
    ["dumbbell flyes", "lateralRaise"],
    ["boxing", "punch"],
    ["box jumps", "boxJump"],
    ["butt kicks", "highKnees"],
    ["flutter kicks", "flutter"],
    ["hip thrusts", "bridge"],
    ["Russian twists", "twist"],
    ["downward dog", "downDog"],
    ["hamstring stretch", "stretch"],
    ["easy run", "run"],
    ["farmer's carry", "walk"],
    ["burpees", "burpee"],
  ];
  expect(cases.map(([name]) => [name, moveFor(name)])).toEqual(cases);
});

it("falls back to the library's name, then to flexing", () => {
  expect(moveFor("prone hold", "Plank")).toBe("plank");
  expect(moveFor("zorbing")).toBe("flex");
  expect(moveFor("")).toBe("flex");
});

it("acts out the last exercise written about", () => {
  expect(lastMove("3 rounds\n20 air squats\n45s plank\n1 min rest")).toBe("plank");
  expect(lastMove("45s squats, 15s rest; 10 push-ups. ")).toBe("pushUp");
  expect(lastMove("20 minute HIIT")).toBe("flex");
  expect(lastMove("")).toBe("flex");
});
