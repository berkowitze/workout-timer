import { useState } from "react";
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
  id,
  name,
  onClose,
}: {
  id: string;
  name: string;
  onClose: () => void;
}) {
  const url = `${window.location.origin}/w/${id}`;
  const [canShare] = useState(() => typeof navigator.share === "function");
  return (
    <Dialog title="Share this workout" onClose={onClose}>
      <p className="mb-4">Anyone with the link can run it. It's also listed under Community.</p>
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
            onClick={() => navigator.share({ title: name, url }).catch(() => {})}
          >
            Send it
          </button>
        )}
      </div>
    </Dialog>
  );
}
