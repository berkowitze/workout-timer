// The workout as the editor holds it: the same tree, plus an id on every row so that
// React and drag-and-drop can follow a row as it moves.

import { newId } from "../lib/id";
import type { Exercise, Leaf, Loop } from "../lib/workout";

export type LeafNode = Leaf & { id: string };
export interface LoopNode extends Omit<Loop, "exercises"> {
  id: string;
  exercises: Node[];
}
export type Node = LeafNode | LoopNode;

export interface Row {
  node: Node;
  depth: number;
  parent: LoopNode | null;
}

export function withIds(exercises: Exercise[]): Node[] {
  return exercises.map((ex) =>
    ex.type === "loop"
      ? { ...ex, id: newId(), exercises: withIds(ex.exercises) }
      : { ...ex, id: newId() }
  );
}

export function withoutIds(nodes: Node[]): Exercise[] {
  return nodes.map((node) => {
    const { id: _id, ...rest } = node;
    void _id;
    return (
      node.type === "loop" ? { ...rest, exercises: withoutIds(node.exercises) } : rest
    ) as Exercise;
  });
}

/** Rows top to bottom. `closed` hides what is inside that loop, for dragging it whole. */
export function flatten(
  nodes: Node[],
  closed?: string,
  depth = 0,
  parent: LoopNode | null = null
): Row[] {
  return nodes.flatMap((node) => [
    { node, depth, parent },
    ...(node.type === "loop" && node.id !== closed
      ? flatten(node.exercises, closed, depth + 1, node)
      : []),
  ]);
}

/** Replace one node with any number of nodes. Rounds left empty disappear. */
export function replace(nodes: Node[], id: string, fn: (node: Node) => Node[]): Node[] {
  return nodes.flatMap((node): Node[] => {
    if (node.id === id) return fn(node);
    if (node.type !== "loop") return [node];
    const exercises = replace(node.exercises, id, fn);
    return exercises.length ? [{ ...node, exercises }] : [];
  });
}

const fresh = (node: Node): Node => withIds(withoutIds([node]))[0];

export const remove = (nodes: Node[], id: string) => replace(nodes, id, () => []);
export const duplicate = (nodes: Node[], id: string) => replace(nodes, id, (n) => [n, fresh(n)]);
export const wrap = (nodes: Node[], id: string, rounds = 3) =>
  replace(nodes, id, (n) => [{ id: newId(), type: "loop", rounds, exercises: [n] }]);
export const unwrap = (nodes: Node[], id: string) =>
  replace(nodes, id, (n) => (n.type === "loop" ? n.exercises : [n]));

/** Move a row out of its rounds, to just after them. */
export function moveOut(nodes: Node[], id: string): Node[] {
  return nodes.flatMap((node): Node[] => {
    if (node.type !== "loop") return [node];
    const child = node.exercises.find((n) => n.id === id);
    if (!child) return [{ ...node, exercises: moveOut(node.exercises, id) }];
    const exercises = node.exercises.filter((n) => n.id !== id);
    return exercises.length ? [{ ...node, exercises }, child] : [child];
  });
}

/** Where a row dropped at `index` can sit, as close as possible to the wanted depth. */
export function fitDepth(rows: Row[], index: number, wanted: number): number {
  const above = rows[index - 1];
  const below = rows[index + 1];
  const max = above ? above.depth + (above.node.type === "loop" ? 1 : 0) : 0;
  const min = below ? below.depth : 0;
  return Math.max(min, Math.min(max, wanted));
}

export function reorder(rows: Row[], from: number, to: number): Row[] {
  const moved = [...rows];
  moved.splice(to, 0, ...moved.splice(from, 1));
  return moved;
}

/** Drop `activeId` where `overId` is, at roughly `wantedDepth`. */
export function move(nodes: Node[], activeId: string, overId: string, wantedDepth: number): Node[] {
  const rows = flatten(nodes, activeId);
  const from = rows.findIndex((r) => r.node.id === activeId);
  const to = rows.findIndex((r) => r.node.id === overId);
  if (from < 0 || to < 0) return nodes;
  const moved = reorder(rows, from, to);
  const depth = fitDepth(moved, to, wantedDepth);
  const result: Node[] = [];
  const open: Node[][] = [result];
  moved.forEach((row, i) => {
    const d = i === to ? depth : row.depth;
    const isOpenLoop = row.node.type === "loop" && row.node.id !== activeId;
    const node = isOpenLoop ? { ...(row.node as LoopNode), exercises: [] as Node[] } : row.node;
    open[d].push(node);
    open.length = d + 1;
    if (isOpenLoop) open.push((node as LoopNode).exercises);
  });
  return prune(result);
}

function prune(nodes: Node[]): Node[] {
  return nodes.flatMap((n): Node[] => {
    if (n.type !== "loop") return [n];
    const exercises = prune(n.exercises);
    return exercises.length ? [{ ...n, exercises }] : [];
  });
}
