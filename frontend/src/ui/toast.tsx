import { createStore, useStore } from "../lib/store";

interface ToastState {
  text: string;
  action?: { label: string; run: () => void };
}
const store = createStore<ToastState | null>(null);
let timer: number | undefined;

// eslint-disable-next-line react-refresh/only-export-components
export function toast(text: string, action?: ToastState["action"]): void {
  store.set({ text, action });
  window.clearTimeout(timer);
  timer = window.setTimeout(() => store.set(null), action ? 7000 : 3500);
}

export function Toaster() {
  const current = useStore(store);
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex justify-center"
    >
      {current && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-full bg-ink px-5 py-3 font-semibold text-board">
          {current.text}
          {current.action && (
            <button
              className="underline decoration-2 underline-offset-4"
              onClick={() => {
                current.action?.run();
                store.set(null);
              }}
            >
              {current.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
