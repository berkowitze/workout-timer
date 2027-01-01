import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Editor } from "../editor/Editor";
import { withIds } from "../editor/tree";
import { api, ApiError, type SavedWorkout } from "../lib/api";
import {
  currentUser,
  refreshUser,
  requireSignIn,
  setGuestTries,
  setPending,
  takePending,
  useGuestTries,
  useUser,
} from "../lib/auth";
import {
  clearDraft,
  draftExercises,
  editDraft,
  getDraft,
  isDirty,
  markSaved,
  openInEditor,
  undo,
  useCanUndo,
  useDraft,
  usePreviousDraft,
} from "../lib/draft";
import { guestId } from "../lib/id";
import { TEMPLATES } from "../lib/templates";
import { expand, formatTotal, toText, type Exercise } from "../lib/workout";
import { begin } from "../timer/session";
import { Icon } from "../ui/Icon";
import { Menu } from "../ui/Menu";
import { Ribbon } from "../ui/Ribbon";
import { copy, ShareDialog } from "../ui/Share";
import { toast } from "../ui/toast";

// Only ever set by a full page load, which is what returning from Google is.
let resume = takePending();

const EXAMPLES = [
  "4 rounds: 45s squats, 15s rest, 45s push-ups, 15s rest",
  "20 minute HIIT, no equipment, easy on the knees",
  "5x5 back squat at 185, 2 min rest. Then 3x10 rows",
];

/** Text to workout, with the ways it can go wrong. Shared by the first ask and later changes. */
function useParser() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const parse = async (text: string): Promise<boolean> => {
    if (!text.trim() || abort.current) return false;
    setError("");
    let signInFor = "";
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    const draft = getDraft();
    const editing = draft.nodes.length > 0;
    try {
      const result = await api.parse(
        {
          text,
          session_id: draft.sessionId,
          ...(currentUser() ? {} : { anonymous_id: guestId() }),
          ...(editing
            ? { current_exercises: draftExercises(draft), current_name: draft.name }
            : {}),
        },
        controller.signal
      );
      if (result.guest_tries_left !== null) setGuestTries(result.guest_tries_left);
      editDraft({
        name: result.name || draft.name || "Workout",
        nodes: withIds(result.exercises),
        sessionId: result.session_id,
        ...(editing ? {} : { prompt: text }),
      });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === "guest_limit") {
        setGuestTries(0);
        signInFor = "Sign in to keep building from text";
      } else if (e instanceof ApiError && e.code === "signed_out") {
        signInFor = "Sign in again to build from text";
      } else if (e instanceof ApiError) setError(e.message);
      else if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
      if (!signInFor) return false;
    } finally {
      abort.current = null;
      setBusy(false);
    }
    setPending({ kind: "parse", text }); // signing in with Google leaves the page
    if (!(await requireSignIn(signInFor))) return false;
    setPending(null);
    return parse(text);
  };
  return { parse, busy, error, cancel: () => abort.current?.abort() };
}

/** What someone without an account can still do. Nothing once signed in. */
function GuestTries() {
  const user = useUser();
  const left = useGuestTries();
  if (user) return null;
  return (
    <p className="mt-2 text-soft">
      {left === null
        ? "No account needed to try it."
        : left > 0
          ? `${left} free ${left === 1 ? "try" : "tries"} left without an account.`
          : "You've used your free tries. Sign in to keep building from text."}
    </p>
  );
}

function Working({ label, onCancel }: { label: string; onCancel: () => void }) {
  return (
    <div role="status" className="mt-4">
      <div className="working flex h-2.5 gap-0.5 overflow-hidden rounded-[3px]">
        {[3, 1, 3, 1, 3, 2].map((w, i) => (
          <span
            key={i}
            style={{
              flex: w,
              animationDelay: `${i * 90}ms`,
              background: i % 2 ? "var(--rest)" : "var(--work)",
            }}
          />
        ))}
      </div>
      <p className="mt-2 flex items-center gap-3 font-semibold">
        {label}
        <button className="link min-h-11" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </div>
  );
}

export default function Create() {
  const draft = useDraft();
  const parser = useParser();
  const [text, setText] = useState(resume?.kind === "parse" ? resume.text : "");
  const [sharing, setSharing] = useState<SavedWorkout | null>(null);
  const empty = draft.nodes.length === 0;

  const submit = async (value = text) => {
    if (await parser.parse(value)) {
      setText("");
      window.scrollTo({ top: 0 });
    }
  };

  const save = async (share = false): Promise<void> => {
    setPending({ kind: "save", share });
    if (
      !(await requireSignIn(
        share ? "Sign in to share this workout" : "Sign in to save this workout"
      ))
    )
      return;
    setPending(null);
    const now = getDraft();
    const body = { name: now.name.trim() || "Workout", exercises: draftExercises(now) };
    try {
      // Saving leaves who can see it alone.
      let saved = now.savedId
        ? await api.updateWorkout(now.savedId, body)
        : await api.createWorkout({ ...body, visibility: share ? "link" : "private" });
      if (share && saved.visibility === "private")
        saved = await api.updateWorkout(saved.id, { visibility: "link" });
      if (!now.name.trim()) editDraft({ name: saved.name });
      markSaved(saved);
      if (share) setSharing(saved);
      else toast("Saved to your library");
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status === 404 && now.savedId) {
        // It was deleted somewhere else, or belongs to another account. Keep the work.
        openInEditor(body.name, body.exercises);
        return save(share);
      }
      toast(e.message);
    }
  };

  // Back from signing in with Google: carry on with what was being done, once the
  // server has confirmed who this is.
  useEffect(() => {
    const action = resume;
    resume = null;
    if (!action) return;
    void refreshUser().then(() =>
      action.kind === "parse" ? submit(action.text) : save(action.share)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page load
  }, []);

  return (
    <>
      {empty ? (
        <Blank text={text} setText={setText} parser={parser} onSubmit={() => void submit()} />
      ) : (
        <Board
          text={text}
          setText={setText}
          parser={parser}
          onSubmit={() => void submit()}
          onSave={(share) => void save(share)}
          onStartOver={() => {
            parser.cancel();
            setText(draft.prompt ?? "");
            clearDraft();
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {sharing && (
        <ShareDialog workout={sharing} onChange={setSharing} onClose={() => setSharing(null)} />
      )}
    </>
  );
}

interface AskProps {
  text: string;
  setText: (text: string) => void;
  parser: ReturnType<typeof useParser>;
  onSubmit: () => void;
}

const submitOnEnter = (onSubmit: () => void) => (e: React.KeyboardEvent) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    onSubmit();
  }
};

function Blank({ text, setText, parser, onSubmit }: AskProps) {
  const previous = usePreviousDraft();

  // Whatever is in the box describes some other workout, so it must not follow this one
  // into the change box. Starting over brings it back.
  const openTimer = (name: string, exercises: Exercise[]) => {
    openInEditor(name, exercises, undefined, text);
    setText("");
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 pb-16 sm:pt-16">
      {previous && previous.nodes.length > 0 && !parser.busy && (
        <button
          className="link mb-4 min-h-11 max-w-full truncate font-semibold"
          onClick={() => {
            setText("");
            undo();
          }}
        >
          Back to {previous.name || "your workout"}
        </button>
      )}
      <h1 className="text-4xl sm:text-5xl">What's the workout?</h1>
      <p className="mt-3 text-lg text-soft">
        Paste it, type it, or just say what you want. You'll get a timer you can run.
      </p>
      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <textarea
          aria-label="Workout"
          className="field min-h-36 resize-y px-4 py-3 text-lg"
          placeholder={"3 rounds\n20 air squats\n45s plank\n1 min rest"}
          maxLength={8000}
          value={text}
          disabled={parser.busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={submitOnEnter(onSubmit)}
        />
        {parser.error && (
          <p role="alert" className="mt-2 font-semibold text-danger">
            {parser.error}
          </p>
        )}
        {parser.busy ? (
          <Working label="Building your workout" onCancel={parser.cancel} />
        ) : (
          <button className="btn btn-main mt-3 w-full text-lg sm:w-auto" disabled={!text.trim()}>
            Build workout
          </button>
        )}
        {!parser.busy && <GuestTries />}
      </form>
      {!parser.busy && (
        <>
          <h2 className="mt-10 text-xl">Try one of these</h2>
          <ul className="mt-2">
            {EXAMPLES.map((example) => (
              <li key={example}>
                <button className="link min-h-11 py-1 text-left" onClick={() => setText(example)}>
                  {example}
                </button>
              </li>
            ))}
          </ul>
          <h2 className="mt-8 text-xl">Or start from a timer</h2>
          <ul className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {TEMPLATES.map((t) => {
              const steps = expand(t.exercises);
              return (
                <li key={t.name}>
                  <button
                    className="group w-full text-left"
                    onClick={() => openTimer(t.name, t.exercises)}
                  >
                    <span className="flex items-baseline justify-between gap-3 pb-1.5">
                      <span className="text-lg font-bold group-hover:underline">{t.name}</span>
                      <span className="text-soft">{formatTotal(steps)}</span>
                    </span>
                    <Ribbon steps={steps} height={14} />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            className="btn btn-line mt-8"
            onClick={() => openTimer("My workout", [{ type: "timed", name: "", duration: 30 }])}
          >
            Build it by hand
          </button>
        </>
      )}
    </div>
  );
}

function Board({
  text,
  setText,
  parser,
  onSubmit,
  onSave,
  onStartOver,
}: AskProps & { onSave: (share: boolean) => void; onStartOver: () => void }) {
  const draft = useDraft();
  const canUndo = useCanUndo();
  const navigate = useNavigate();
  const exercises = useMemo(() => draftExercises(draft), [draft]);
  const steps = useMemo(() => expand(exercises), [exercises]);
  const dirty = isDirty(draft);

  const start = () => {
    const ok = begin({
      name: draft.name || "Workout",
      exercises,
      workoutId: dirty ? null : draft.savedId,
    });
    if (ok) void navigate("/run");
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pt-2 pb-36">
      <button className="link min-h-11 font-semibold" onClick={onStartOver}>
        Start over
      </button>
      <div className="flex items-center gap-1">
        <input
          aria-label="Workout name"
          className="min-w-0 flex-1 rounded-lg bg-transparent py-1 text-3xl font-extrabold tracking-tight focus:outline-none focus-visible:outline-none focus:shadow-[0_3px_0_var(--work)]"
          value={draft.name}
          placeholder="Name this workout"
          maxLength={255}
          onChange={(e) => editDraft({ name: e.target.value }, "title")}
        />
        <button
          className="btn-icon"
          aria-label="Undo"
          disabled={!canUndo}
          style={{ opacity: canUndo ? 1 : 0.35 }}
          onClick={undo}
        >
          <Icon name="undo" />
        </button>
        <Menu
          label="Workout options"
          items={[
            { label: "Share", onSelect: () => onSave(true) },
            {
              label: "Copy as text",
              onSelect: () => void copy(`${draft.name}\n${toText(exercises)}`, "Copied"),
            },
          ]}
        />
      </div>
      <p className="mt-1 mb-2 text-soft">
        {steps.length > 0
          ? `${formatTotal(steps)}, ${steps.length} ${steps.length === 1 ? "step" : "steps"}`
          : "Add an exercise to get going"}
      </p>
      <Ribbon steps={steps} height={18} />

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        {parser.busy ? (
          <Working label="Changing your workout" onCancel={parser.cancel} />
        ) : (
          <div className="flex gap-2">
            <input
              aria-label="Describe a change"
              className="field flex-1"
              placeholder="Add a warm-up"
              maxLength={8000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button className="btn btn-line" disabled={!text.trim()}>
              Change
            </button>
          </div>
        )}
        {!parser.busy && <GuestTries />}
        {parser.error && (
          <p role="alert" className="mt-2 font-semibold text-danger">
            {parser.error}
          </p>
        )}
      </form>

      <div
        className={`mt-4 ${parser.busy ? "pointer-events-none opacity-50" : ""}`}
        inert={parser.busy}
      >
        <Editor
          nodes={draft.nodes}
          onChange={(nodes, key) => editDraft({ nodes }, key)}
          onUndo={undo}
        />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-line bg-board pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl gap-2 px-4 py-3">
          <button
            className="btn btn-line"
            disabled={!dirty && draft.savedId !== null}
            onClick={() => onSave(false)}
          >
            {!dirty && draft.savedId ? "Saved" : "Save"}
          </button>
          <button
            className="btn btn-main flex-1 text-lg"
            disabled={steps.length === 0 || parser.busy}
            onClick={start}
          >
            <Icon name="play" size={20} /> Start
          </button>
        </div>
      </div>
    </div>
  );
}
