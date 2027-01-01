import { useState } from "react";
import { api, ApiError } from "../lib/api";
import { answerAsk, goToGoogle, setPending, signIn, useAuthAsk } from "../lib/auth";
import { Dialog } from "./Dialog";

export function AuthForm({
  onDone,
  next,
  onMode,
  startForgot = false,
}: {
  onDone: () => void;
  next?: string;
  /** For a page whose title follows the form. */
  onMode?: (creating: boolean) => void;
  startForgot?: boolean;
}) {
  const [forgot, setForgot] = useState(startForgot);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const creating = mode === "register";
  const switchTo = (next: "login" | "register") => {
    setMode(next);
    onMode?.(next === "register");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signIn(mode, email, password);
      onDone();
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (err.code === "email_taken") switchTo("login");
      setError(err.message);
      setBusy(false);
    }
  };

  if (forgot)
    return <ForgotPassword email={email} setEmail={setEmail} onBack={() => setForgot(false)} />;
  return (
    <div>
      <button type="button" className="btn btn-line w-full" onClick={() => goToGoogle(next)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
          <path
            fill="#4285F4"
            d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.2a5.3 5.3 0 01-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.6z"
          />
          <path
            fill="#34A853"
            d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A11.5 11.5 0 0012 23.5z"
          />
          <path fill="#FBBC05" d="M5.6 14.2a6.9 6.9 0 010-4.4v-3H1.8a11.5 11.5 0 000 10.4z" />
          <path
            fill="#EA4335"
            d="M12 5.1c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.5 11.5 0 001.8 6.8l3.8 3C6.5 7.1 9 5.1 12 5.1z"
          />
        </svg>
        Continue with Google
      </button>
      <p className="my-4 text-center text-soft">or use your email</p>
      <form onSubmit={submit} className="space-y-5">
        <label className="block">
          <span className="mb-1 block font-semibold">Email</span>
          <input
            className="field"
            type="email"
            name="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">Password</span>
          <input
            className="field"
            type="password"
            name="password"
            autoComplete={creating ? "new-password" : "current-password"}
            minLength={creating ? 8 : undefined}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {creating && <span className="mt-1 block text-soft">At least 8 characters</span>}
        </label>
        {error && (
          <p role="alert" className="font-semibold text-danger">
            {error}
          </p>
        )}
        <button className="btn btn-main w-full" disabled={busy}>
          {busy ? "One moment" : creating ? "Create account" : "Sign in"}
        </button>
      </form>
      {!creating && (
        <p className="mt-2 text-center">
          <button
            type="button"
            className="link min-h-11"
            onClick={() => {
              setForgot(true);
              setError("");
            }}
          >
            Forgot your password?
          </button>
        </p>
      )}
      <p className="mt-2 text-center">
        {creating ? "Already have an account?" : "New here?"}{" "}
        <button
          type="button"
          className="link min-h-11 font-bold"
          onClick={() => {
            switchTo(creating ? "login" : "register");
            setError("");
          }}
        >
          {creating ? "Sign in" : "Create an account"}
        </button>
      </p>
      {creating && (
        <p className="mt-2 text-center">
          <a className="link text-soft" href="/privacy" target="_blank">
            What's kept about you
          </a>
        </p>
      )}
    </div>
  );
}

function ForgotPassword({
  email,
  setEmail,
  onBack,
}: {
  email: string;
  setEmail: (email: string) => void;
  onBack: () => void;
}) {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.forgotPassword(email);
      setSent(true);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {sent ? (
        <p role="status">
          If there's an account for <span className="font-semibold break-words">{email}</span>,
          we've emailed it a link to set a new password. The link works for an hour. If you don't
          see it, check your spam folder.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <p>Enter your email and we'll send you a link to set a new password.</p>
          <label className="block">
            <span className="mb-1 block font-semibold">Email</span>
            <input
              className="field"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="font-semibold text-danger">
              {error}
            </p>
          )}
          <button className="btn btn-main w-full" disabled={busy}>
            {busy ? "One moment" : "Send link"}
          </button>
        </form>
      )}
      <p className="mt-4 text-center">
        <button type="button" className="link min-h-11 font-bold" onClick={onBack}>
          Back to sign in
        </button>
      </p>
    </div>
  );
}

/** Opens whenever something calls requireSignIn(). */
export function AuthDialog() {
  const ask = useAuthAsk();
  if (!ask) return null;
  const close = (done: boolean) => {
    if (!done) setPending(null);
    answerAsk(done);
  };
  return (
    <Dialog title={ask.reason} onClose={() => close(false)}>
      <AuthForm onDone={() => close(true)} />
    </Dialog>
  );
}
