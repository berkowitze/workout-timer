import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router";
import { refreshUser, signOut, useUser } from "./lib/auth";
import Create from "./pages/Create";
import History from "./pages/History";
import Library from "./pages/Library";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Run from "./pages/Run";
import WorkoutPage from "./pages/Workout";
import { controls, getSession, useSession } from "./timer/session";
import { AuthDialog } from "./ui/AuthForm";
import { Icon } from "./ui/Icon";
import { Menu } from "./ui/Menu";
import { SettingsDialog } from "./ui/SettingsDialog";
import { toast, Toaster } from "./ui/toast";

const Admin = lazy(() => import("./pages/admin"));

export default function App() {
  const { pathname } = useLocation();
  const running = pathname === "/run";

  useEffect(() => {
    void refreshUser();
    const onVisible = () => document.visibilityState === "visible" && void refreshUser();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // Leaving the run screen by any route, including the back button, pauses it.
  useEffect(() => {
    if (!running && getSession()?.run.status === "running") controls.pause();
  }, [running]);

  return (
    <>
      {!running && <Header />}
      <main>
        <Suspense fallback={<p className="p-8 text-soft">Loading</p>}>
          <Routes>
            <Route path="/" element={<Create />} />
            <Route path="/run" element={<Run />} />
            <Route path="/library" element={<Library />} />
            <Route path="/w/:id" element={<WorkoutPage />} />
            <Route path="/history" element={<History />} />
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="*" element={<Missing />} />
          </Routes>
        </Suspense>
      </main>
      <AuthDialog />
      <Toaster />
    </>
  );
}

function Missing() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-4xl">There's nothing here</h1>
      <Link className="btn btn-main mt-6" to="/">
        Build a workout
      </Link>
    </div>
  );
}

function Header() {
  const user = useUser();
  const session = useSession();
  const [settings, setSettings] = useState(false);
  const unfinished = session && session.run.status !== "done";
  const tab = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center px-2 font-bold sm:px-3 ${isActive ? "underline decoration-4 underline-offset-8" : "text-soft hover:text-ink"}`;
  return (
    <header>
      <div className="mx-auto flex max-w-4xl items-center px-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
        <nav className="flex min-w-0 flex-1 items-center">
          <NavLink to="/" end className={tab}>
            Build
          </NavLink>
          <NavLink to="/library" className={tab}>
            Library
          </NavLink>
          <NavLink to="/history" className={tab}>
            History
          </NavLink>
          {user?.is_admin && (
            <NavLink to="/admin" className={tab}>
              Admin
            </NavLink>
          )}
        </nav>
        <button
          className="btn-icon"
          aria-label="Sound and timer settings"
          onClick={() => setSettings(true)}
        >
          <Icon name="settings" />
        </button>
        {user ? (
          <Menu
            icon="person"
            label={`Account, ${user.email}`}
            items={[
              {
                label: "Sign out",
                onSelect: () => {
                  signOut().then(
                    () => toast("Signed out"),
                    (e: Error) => toast(e.message)
                  );
                },
              },
            ]}
          />
        ) : (
          <Link to="/login" className="btn px-3!">
            Sign in
          </Link>
        )}
      </div>
      {unfinished && (
        <div className="mx-auto mt-2 max-w-4xl px-4">
          <Link
            to="/run"
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-ready px-4 font-bold text-[#101b3b]"
          >
            <span className="min-w-0 truncate">{session.name} is paused</span>
            <span className="underline decoration-2 underline-offset-4">Go back to it</span>
          </Link>
        </div>
      )}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </header>
  );
}
