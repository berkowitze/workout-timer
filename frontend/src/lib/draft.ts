// The workout on the board. Kept in localStorage, so closing the tab or signing in
// with Google never loses it.

import { withIds, withoutIds, type Node } from "../editor/tree";
import type { Exercise } from "./workout";
import { createStore, useStore } from "./store";

export interface Draft {
  name: string;
  nodes: Node[];
  /** The library workout this edits, if it is one of ours. */
  savedId: string | null;
  isShared: boolean;
  /** What was last saved, to know whether there is anything to save. */
  saved: string | null;
  /** Ties follow-up requests to the same AI conversation. */
  sessionId?: string;
  /** What was typed to build it, so starting over can begin from the same words. */
  prompt?: string;
}

const EMPTY: Draft = { name: "", nodes: [], savedId: null, isShared: false, saved: null };

const draftStore = createStore<Draft>(EMPTY, {
  key: "countdown.draft",
  revive: (saved) =>
    Array.isArray((saved as Draft)?.nodes) ? { ...EMPTY, ...(saved as Draft) } : EMPTY,
});
const undoStore = createStore<Draft[]>([]);
let lastKey = "";
let lastAt = 0;

export const useDraft = () => useStore(draftStore);
export const useCanUndo = () => useStore(undoStore).length > 0;
/** The draft that undo would bring back. */
export const usePreviousDraft = (): Draft | undefined => useStore(undoStore).at(-1);
export const getDraft = () => draftStore.get();

/** `key` groups rapid edits to one field, like typing, into a single undo. */
export function editDraft(change: Partial<Draft>, key = ""): void {
  const now = Date.now();
  const sameEdit = key !== "" && key === lastKey && now - lastAt < 2000;
  if (!sameEdit) undoStore.set((past) => [...past.slice(-49), draftStore.get()]);
  lastKey = key;
  lastAt = now;
  draftStore.set((d) => ({ ...d, ...change }));
}

export function undo(): void {
  const past = undoStore.get();
  const previous = past[past.length - 1];
  if (!previous) return;
  lastKey = "";
  undoStore.set(past.slice(0, -1));
  draftStore.set((now) => {
    // Undoing an edit must not forget a save made since.
    const sameWorkout = previous.nodes.length > 0 && now.nodes.length > 0 && !previous.savedId;
    return sameWorkout
      ? { ...previous, savedId: now.savedId, saved: now.saved, isShared: now.isShared }
      : previous;
  });
}

/** Comparable text: key order and absent fields must not look like a change. */
function canonical(name: string, exercises: Exercise[]): string {
  return JSON.stringify([name, exercises], (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort())
      : v
  );
}

export const isDirty = (d: Draft) => canonical(d.name, draftExercises(d)) !== d.saved;

export function markSaved(workout: {
  id: string;
  name: string;
  exercises: Exercise[];
  is_shared: boolean;
}): void {
  draftStore.set((d) => ({
    ...d,
    savedId: workout.id,
    isShared: workout.is_shared,
    saved: canonical(workout.name, workout.exercises),
  }));
}

/** Put a workout on the board. Pass `own` when saving should update that workout. */
export function openInEditor(
  name: string,
  exercises: Exercise[],
  own?: { id: string; isShared: boolean }
): void {
  editDraft({
    name,
    nodes: withIds(exercises),
    savedId: own?.id ?? null,
    isShared: own?.isShared ?? false,
    saved: own ? canonical(name, exercises) : null,
    sessionId: undefined,
    prompt: undefined,
  });
}

export const clearDraft = () => editDraft({ ...EMPTY, sessionId: undefined, prompt: undefined });

/** The library copy is gone, so the draft is a new workout again. */
export function forgetSaved(id: string): void {
  if (draftStore.get().savedId === id)
    draftStore.set((d) => ({ ...d, savedId: null, saved: null, isShared: false }));
}

/** The draft as a real workout: rows nobody has named yet still have to be called something. */
export function draftExercises(d: Draft): Exercise[] {
  const fill = (list: Exercise[]): Exercise[] =>
    list.map((ex) => {
      if (ex.type === "loop") return { ...ex, exercises: fill(ex.exercises) };
      return ex.type !== "rest" && !ex.name.trim() ? { ...ex, name: "Exercise" } : ex;
    });
  return fill(withoutIds(d.nodes));
}
