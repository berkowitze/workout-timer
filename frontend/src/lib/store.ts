import { useSyncExternalStore } from "react";

export interface Store<T> {
  get(): T;
  set(next: T | ((current: T) => T)): void;
  subscribe(listener: () => void): () => void;
}

/** A tiny shared store, optionally kept in localStorage. */
export function createStore<T>(
  initial: T,
  persist?: { key: string; revive?: (saved: unknown) => T }
): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  if (persist) {
    try {
      const saved = localStorage.getItem(persist.key);
      if (saved !== null)
        value = persist.revive ? persist.revive(JSON.parse(saved)) : JSON.parse(saved);
    } catch {
      // Unreadable or blocked storage: start fresh.
    }
  }
  return {
    get: () => value,
    set(next) {
      const updated = typeof next === "function" ? (next as (current: T) => T)(value) : next;
      if (Object.is(updated, value)) return;
      value = updated;
      if (persist) {
        try {
          if (value === null) localStorage.removeItem(persist.key);
          else localStorage.setItem(persist.key, JSON.stringify(value));
        } catch {
          // Private browsing or full storage: keep working from memory.
        }
      }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
