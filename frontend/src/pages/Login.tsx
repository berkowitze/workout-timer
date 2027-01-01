import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useUser } from "../lib/auth";
import { AuthForm } from "../ui/AuthForm";
import { Page } from "../ui/Page";

export default function Login() {
  const user = useUser();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(false);
  if (user) return <Navigate to="/" replace />;
  return (
    <Page width="max-w-sm">
      <h1 className="display mb-6 text-5xl sm:text-6xl">
        {creating ? "Create your account" : "Sign in"}
      </h1>
      {params.get("error") === "google" && (
        <p role="alert" className="mb-4 font-semibold text-danger">
          Google sign-in didn't finish. Try again, or use your email.
        </p>
      )}
      <AuthForm
        startForgot={params.has("forgot")}
        next="/"
        onDone={() => void navigate("/", { replace: true })}
        onMode={setCreating}
      />
    </Page>
  );
}
