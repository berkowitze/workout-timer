import { useState } from "react";
import { api, ApiError, type SavedWorkout } from "../lib/api";
import { Dialog } from "./Dialog";
import { toast } from "./toast";

// eslint-disable-next-line react-refresh/only-export-components
export async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast("Couldn't copy. Select the text and copy it instead.");
  }
}

export function ShareDialog({
  workout,
  onChange,
  onClose,
}: {
  workout: SavedWorkout;
  onChange: (workout: SavedWorkout) => void;
  onClose: () => void;
}) {
  const url = `${window.location.origin}/w/${workout.id}`;
  const [canShare] = useState(() => typeof navigator.share === "function");
  const [busy, setBusy] = useState(false);
  const list = async (listed: boolean) => {
    setBusy(true);
    try {
      onChange(await api.updateWorkout(workout.id, { visibility: listed ? "public" : "link" }));
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Share this workout" onClose={onClose}>
      <p className="mb-4">Anyone with the link can run it. They don't need an account.</p>
      <input
        className="field mb-3"
        readOnly
        value={url}
        aria-label="Link"
        onFocus={(e) => e.target.select()}
      />
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-main" onClick={() => void copy(url, "Link copied")}>
          Copy link
        </button>
        {canShare && (
          <button
            className="btn btn-line"
            onClick={() => navigator.share({ title: workout.name, url }).catch(() => {})}
          >
            Send it
          </button>
        )}
      </div>
      {workout.is_mine && (
        <label className="mt-5 flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-work"
            checked={workout.visibility === "public"}
            disabled={busy}
            onChange={(e) => void list(e.target.checked)}
          />
          <span>
            <span className="block font-semibold">List it under Community</span>
            <span className="block text-soft">
              Everyone can find it there, not just people with the link.
            </span>
          </span>
        </label>
      )}
    </Dialog>
  );
}
