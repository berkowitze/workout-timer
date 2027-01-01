import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "../lib/api";
import { deleteAccount } from "../lib/auth";
import { Dialog } from "./Dialog";
import { toast } from "./toast";

export function DeleteAccountDialog({ email, onClose }: { email: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const matches = typed.trim().toLowerCase() === email;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matches) return;
    setBusy(true);
    setError("");
    try {
      await deleteAccount(typed);
      onClose();
      toast("Your account is deleted");
      void navigate("/", { replace: true });
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Dialog title="Delete your account?" onClose={onClose}>
      <p className="mb-3">
        This deletes your account, your saved workouts, your history and everything you've typed to
        build a workout. Links you've shared stop working. It can't be undone.
      </p>
      <p className="mb-4 text-soft">
        If someone else has run a workout you shared, it stays in their history, with nothing to say
        it was yours.
      </p>
      <form onSubmit={submit}>
        <label className="block">
          <span className="mb-1 block">
            Type <span className="font-semibold break-words">{email}</span> to confirm
          </span>
          <input
            className="field"
            type="email"
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="mt-2 font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn bg-danger text-board" disabled={!matches || busy}>
            {busy ? "One moment" : "Delete account"}
          </button>
          <button type="button" className="btn btn-line" onClick={onClose}>
            Keep it
          </button>
        </div>
      </form>
    </Dialog>
  );
}
