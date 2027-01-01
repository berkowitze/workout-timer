import { createStore, useStore } from "./store";

export interface Settings {
  /** 0 to 1. 0 is off. */
  volume: number;
  voice: boolean;
  vibrate: boolean;
  /** Seconds before the first timed exercise. */
  getReady: number;
  /** iPhone only: ignore the silent switch, at the cost of pausing other audio. */
  overrideSilent: boolean;
}

const DEFAULTS: Settings = {
  volume: 0.8,
  voice: false,
  vibrate: true,
  getReady: 10,
  overrideSilent: false,
};

export const settingsStore = createStore<Settings>(DEFAULTS, {
  key: "countdown.settings",
  revive: (saved) => ({ ...DEFAULTS, ...(saved as Partial<Settings>) }),
});
export const useSettings = () => useStore(settingsStore);
export const updateSettings = (change: Partial<Settings>) =>
  settingsStore.set((s) => ({ ...s, ...change }));
