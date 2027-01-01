import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ApiError } from "../lib/api";
import { resetPassword } from "../lib/auth";
import { toast } from "../ui/toast";

/** Where the link in a password reset email leads. */
export default function ResetPassword() {
  const { hash } = useLocation();
  const token = hash.slice(1);
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await resetPassword(token, password);
      toast("Password changed. You're signed in.");
      void navigate("/", { replace: true });
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setError(err);
      setBusy(false);
    }
  };

  if (!token || error?.code === "bad_link") {
    return (
      <div className="mx-auto max-w-sm px-4 py-10">
        <h1 className="mb-4 text-4xl">This link doesn't work</h1>
        <p className="mb-6 text-lg">
          {error?.message ?? "Part of it is missing. Try opening it from the email again."}
        </p>
        <Link className="btn btn-main" to="/login?forgot=1">
          Get a new link
        </Link>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-sm px-4 py-10">
      <h1 className="mb-6 text-4xl">Set a new password</h1>
      <form onSubmit={submit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block font-semibold">New password</span>
          <input
            className="field"
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <span className="mt-1 block text-soft">
            At least 8 characters. This signs you out everywhere else.
          </span>
        </label>
        {error && (
          <p role="alert" className="font-semibold text-danger">
            {error.message}
          </p>
        )}
        <button className="btn btn-main w-full" disabled={busy}>
          {busy ? "One moment" : "Change password"}
        </button>
      </form>
    </div>
  );
}
