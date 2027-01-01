import { describe, expect, it } from "vitest";
import * as tree from "./tree";

const ex = (name: string): tree.Node => ({ id: name, type: "numeric", name, count: 5 });
const loop = (id: string, ...exercises: tree.Node[]): tree.Node => ({
  id,
  type: "loop",
  rounds: 3,
  exercises,
});
const show = (nodes: tree.Node[]): string =>
  nodes.map((n) => (n.type === "loop" ? `${n.id}(${show(n.exercises)})` : n.id)).join(" ");

const start = [ex("a"), loop("L", ex("b"), ex("c")), ex("d")];

describe("move", () => {
  it("reorders at the top level", () => {
    expect(show(tree.move(start, "d", "a", 0))).toBe("d a L(b c)");
  });
  it("drags a row into rounds", () => {
    expect(show(tree.move(start, "a", "b", 1))).toBe("L(b a c) d");
  });
  it("is forced inside when there are rounds rows on both sides", () => {
    expect(show(tree.move(start, "a", "b", 0))).toBe("L(b a c) d");
  });
  it("chooses by depth at the bottom edge of the rounds", () => {
    expect(show(tree.move(start, "b", "c", 1))).toBe("a L(c b) d");
    expect(show(tree.move(start, "b", "c", 0))).toBe("a L(c) b d");
  });
  it("carries a whole set of rounds", () => {
    expect(show(tree.move(start, "L", "d", 0))).toBe("a d L(b c)");
  });
  it("drops rounds that end up empty", () => {
    expect(show(tree.move([ex("a"), loop("L", ex("b"))], "b", "a", 0))).toBe("b a");
  });
  it("never loses a row, whatever is dropped where", () => {
    const big = [
      ex("a"),
      loop("L", ex("b"), loop("M", ex("c"), ex("d")), ex("e")),
      ex("f"),
      loop("N", ex("g")),
    ];
    const leaves = (n: tree.Node[]) =>
      tree
        .flatten(n)
        .filter((r) => r.node.type !== "loop")
        .map((r) => r.node.id)
        .sort();
    for (const active of tree.flatten(big)) {
      for (const over of tree.flatten(big, active.node.id)) {
        for (const depth of [0, 1, 2, 3]) {
          expect(leaves(tree.move(big, active.node.id, over.node.id, depth))).toEqual(leaves(big));
        }
      }
    }
  });
});

describe("row actions", () => {
  it("moves out, wraps, unwraps and removes", () => {
    expect(show(tree.moveOut(start, "b"))).toBe("a L(c) b d");
    expect(show(tree.unwrap(start, "L"))).toBe("a b c d");
    expect(show(tree.remove(tree.remove(start, "b"), "c"))).toBe("a d");
    expect(tree.wrap(start, "a")[0]).toMatchObject({ type: "loop", rounds: 3 });
  });
  it("gives copies their own ids", () => {
    const ids = tree.flatten(tree.duplicate(start, "L")).map((r) => r.node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("round-trips through the stored format", () => {
    const stored = tree.withoutIds(start);
    expect(JSON.stringify(stored)).not.toContain('"id"');
    expect(tree.withoutIds(tree.withIds(stored))).toEqual(stored);
  });
});
