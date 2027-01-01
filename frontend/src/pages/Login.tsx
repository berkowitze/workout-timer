import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useUser } from "../lib/auth";
import { AuthForm } from "../ui/AuthForm";

export default function Login() {
  const user = useUser();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  if (user) return <Navigate to="/" replace />;
  return (
    <div className="mx-auto max-w-sm px-4 py-10">
      <h1 className="mb-6 text-4xl">Sign in</h1>
      {params.get("error") === "google" && (
        <p role="alert" className="mb-4 font-semibold text-danger">
          Google sign-in didn't finish. Try again, or use your email.
        </p>
      )}
      <AuthForm
        startForgot={params.has("forgot")}
        next="/"
        onDone={() => void navigate("/", { replace: true })}
      />
    </div>
  );
}
