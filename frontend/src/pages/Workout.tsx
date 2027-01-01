import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ApiError, type SavedWorkout } from "../lib/api";
import { useUser } from "../lib/auth";
import { forgetSaved, openInEditor } from "../lib/draft";
import { expand, formatTotal, toText } from "../lib/workout";
import { begin } from "../timer/session";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Menu } from "../ui/Menu";
import { Ribbon } from "../ui/Ribbon";
import { copy, ShareDialog } from "../ui/Share";
import { StepList } from "../ui/StepList";
import { toast } from "../ui/toast";

export default function WorkoutPage() {
  const { id = "" } = useParams();
  const user = useUser();
  const navigate = useNavigate();
  const [workout, setWorkout] = useState<SavedWorkout | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [dialog, setDialog] = useState<"share" | "delete" | null>(null);

  useEffect(() => {
    let current = true;
    api.getWorkout(id).then(
      (w) => {
        if (!current) return;
        setWorkout(w);
        setError(null);
      },
      (e) => current && e instanceof ApiError && setError(e)
    );
    return () => {
      current = false;
    };
  }, [id, user?.id, attempt]);

  const title = workout?.id === id ? workout.name : null;
  useEffect(() => {
    if (title) document.title = title;
    return () => {
      document.title = "Countdown";
    };
  }, [title]);

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-3xl">
          {error.status === 404 ? "This workout isn't available" : "That didn't load"}
        </h1>
        <p className="my-4 text-lg">{error.message}</p>
        {error.status === 404 ? (
          <Link className="btn btn-main" to="/library?tab=community">
            Browse workouts
          </Link>
        ) : (
          <button className="btn btn-main" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        )}
      </div>
    );
  }
  if (!workout || workout.id !== id) {
    return (
      <p role="status" className="mx-auto max-w-2xl px-4 py-12 text-soft">
        Loading
      </p>
    );
  }

  const steps = expand(workout.exercises);
  const edit = () => {
    openInEditor(workout.name, workout.exercises, workout.is_mine ? id : undefined);
    void navigate("/");
  };
  const act = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      toast(e.message);
    }
  };
  const shared = workout.visibility !== "private";
  const setShared = (share: boolean) =>
    act(async () => {
      setWorkout(await api.updateWorkout(id, { visibility: share ? "link" : "private" }));
      if (share) setDialog("share");
      else toast("Only you can see it now");
    });

  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 pb-36">
      <div className="flex items-start gap-2">
        <h1 className="min-w-0 flex-1 pt-1 text-4xl break-words">{workout.name}</h1>
        <Menu
          label="Workout options"
          items={[
            {
              label: "Copy as text",
              onSelect: () => void copy(`${workout.name}\n${toText(workout.exercises)}`, "Copied"),
            },
            ...(shared ? [{ label: "Share link", onSelect: () => setDialog("share") }] : []),
            ...(workout.is_mine
              ? [
                  shared
                    ? { label: "Stop sharing", onSelect: () => void setShared(false) }
                    : { label: "Share", onSelect: () => void setShared(true) },
                  { label: "Delete", danger: true, onSelect: () => setDialog("delete") },
                ]
              : []),
          ]}
        />
      </div>
      <p className="mt-2 mb-2 text-soft">
        {formatTotal(steps)}, {steps.length} {steps.length === 1 ? "step" : "steps"}
      </p>
      <Ribbon steps={steps} height={18} />
      <div className="mt-5">
        <StepList exercises={workout.exercises} />
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-line bg-board pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl gap-2 px-4 py-3">
          <button className="btn btn-line" onClick={edit}>
            {workout.is_mine ? "Edit" : "Edit a copy"}
          </button>
          <button
            className="btn btn-main flex-1 text-lg"
            onClick={() =>
              begin({ name: workout.name, exercises: workout.exercises, workoutId: id }) &&
              void navigate("/run")
            }
          >
            <Icon name="play" size={20} /> Start
          </button>
        </div>
      </div>
      {dialog === "share" && (
        <ShareDialog workout={workout} onChange={setWorkout} onClose={() => setDialog(null)} />
      )}
      {dialog === "delete" && (
        <Dialog title={`Delete ${workout.name}?`} onClose={() => setDialog(null)}>
          <p className="mb-5">
            {shared ? "The link you shared will stop working. " : ""}Runs you've done stay in your
            history.
          </p>
          <div className="flex gap-2">
            <button
              className="btn bg-danger text-board"
              onClick={() =>
                void act(async () => {
                  await api.deleteWorkout(id);
                  forgetSaved(id);
                  toast("Deleted");
                  void navigate("/library?tab=mine", { replace: true });
                })
              }
            >
              Delete workout
            </button>
            <button className="btn btn-line" onClick={() => setDialog(null)}>
              Keep it
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
