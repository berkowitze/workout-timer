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
import { lastMove, moveFor } from "../lib/moves";
import { TEMPLATES } from "../lib/templates";
import { expand, toText, type Exercise } from "../lib/workout";
import { begin } from "../timer/session";
import { Buddy, BuddyAsleep } from "../ui/Buddy";
import { Icon } from "../ui/Icon";
import { Menu } from "../ui/Menu";
import { BottomBar, Page } from "../ui/Page";
import { Ribbon } from "../ui/Ribbon";
import { copy, ShareDialog } from "../ui/Share";
import { toast } from "../ui/toast";
import { Total, Totals } from "../ui/Totals";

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

/**
 * What someone without an account can still do. Nothing once signed in, and someone already
 * editing only needs to hear it once there is a number.
 */
function GuestTries({ editing = false, className }: { editing?: boolean; className: string }) {
  const user = useUser();
  const left = useGuestTries();
  if (user || (editing && left === null)) return null;
  return (
    <p className={`text-soft ${className}`}>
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
      <div className="working flex h-2.5 gap-0.5 overflow-hidden rounded-[4px]">
        {[3, 1, 3, 1, 3, 2].map((w, i) => (
          <span
            key={i}
            style={{
              flex: w,
              animationDelay: `${i * 90}ms`,
              background: i % 2 ? "var(--rest-fill)" : "var(--work-fill)",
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

function Back({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      className="-ml-1.5 flex min-h-11 max-w-full items-center gap-0.5 font-semibold text-soft hover:text-ink"
      onClick={onClick}
    >
      <Icon name="back" size={20} />
      <span className="truncate">{label}</span>
    </button>
  );
}

function Blank({ text, setText, parser, onSubmit }: AskProps) {
  const previous = usePreviousDraft();
  const box = useRef<HTMLTextAreaElement>(null);

  // Whatever is in the box describes some other workout, so it must not follow this one
  // into the change box. Starting over brings it back.
  const openTimer = (name: string, exercises: Exercise[]) => {
    openInEditor(name, exercises, undefined, text);
    setText("");
  };

  return (
    <Page>
      {previous && previous.nodes.length > 0 && !parser.busy && (
        <Back
          label={`Back to ${previous.name || "your workout"}`}
          onClick={() => {
            setText("");
            undo();
          }}
        />
      )}
      <h1 className="display text-6xl sm:text-7xl">What's the workout?</h1>
      {/* Kept clear of Buddy, who stands below on the right. */}
      <p className="mt-3 pr-20 text-lg text-pretty text-soft">
        Paste it, type it, or just say what you want. You'll get a timer you can run.
      </p>
      <form
        className="mt-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onSubmit();
          else box.current?.focus();
        }}
      >
        <div className="relative">
          {/* His feet stop short of the edge of the drawing, hence the overlap. */}
          {!parser.busy && (
            <div aria-hidden className="pointer-events-none absolute right-3 bottom-full -mb-1.5">
              {text.trim() ? (
                <Buddy move={lastMove(text)} className="block size-16 text-work sm:size-18" />
              ) : (
                <BuddyAsleep className="block size-16 text-rest sm:size-18" />
              )}
            </div>
          )}
          <div className="rounded-xl bg-sheet shadow-[inset_0_0_0_1.5px_var(--line)] has-[textarea:focus]:shadow-[inset_0_0_0_2.5px_var(--work)]">
            <textarea
              ref={box}
              aria-label="Workout"
              className="block field-sizing-content max-h-[60dvh] min-h-36 w-full resize-none bg-transparent px-4 py-3 text-lg focus:outline-none"
              placeholder={"3 rounds\n20 air squats\n45s plank\n1 min rest"}
              maxLength={8000}
              value={text}
              disabled={parser.busy}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={submitOnEnter(onSubmit)}
            />
            {!parser.busy && (
              <div className="flex flex-col gap-2 p-2 sm:flex-row sm:items-center">
                <GuestTries className="px-2 text-base" />
                <button className="btn btn-main text-lg sm:ml-auto">Build workout</button>
              </div>
            )}
          </div>
        </div>
        {parser.error && (
          <p role="alert" className="mt-2 font-semibold text-danger">
            {parser.error}
          </p>
        )}
        {parser.busy && <Working label="Building your workout" onCancel={parser.cancel} />}
      </form>
      {!parser.busy && (
        <>
          {!text && (
            <>
              <p className="mt-5 text-soft">For example</p>
              <ul className="divide-y divide-line">
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <button
                      className="-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-[4px] px-2 py-2 text-left hover:bg-ink/5"
                      onClick={() => {
                        setText(example);
                        box.current?.focus();
                      }}
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h2 className="mt-10 text-xl">Ready-made timers</h2>
          <ul className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {TEMPLATES.map((t) => {
              const steps = expand(t.exercises);
              const first = steps[0].exercise;
              return (
                <li key={t.name}>
                  <button
                    className="group flex w-full items-start gap-3 text-left"
                    onClick={() => openTimer(t.name, t.exercises)}
                  >
                    <Buddy
                      move={moveFor(first.type === "rest" ? "" : first.name)}
                      className={`size-10 ${first.type === "numeric" ? "text-reps" : "text-work"}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-lg font-bold group-hover:underline">{t.name}</span>
                        <Total steps={steps} className="text-2xl" />
                      </span>
                      <span className="mb-1.5 block text-base text-soft">{t.about}</span>
                      <Ribbon steps={steps} height={14} />
                    </span>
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
    </Page>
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
    <Page className="pb-36">
      <Back label="Start over" onClick={onStartOver} />
      <div className="flex items-center gap-1">
        <input
          aria-label="Workout name"
          className="display min-w-0 flex-1 bg-transparent py-1 text-4xl sm:text-5xl focus:outline-none focus-visible:outline-none focus:shadow-[0_3px_0_var(--work)]"
          value={draft.name}
          placeholder="Name this workout"
          maxLength={255}
          onChange={(e) => editDraft({ name: e.target.value }, "title")}
        />
        {/* Holds the space, so nothing moves when there is first something to undo. */}
        <div className="w-11 shrink-0">
          {canUndo && (
            <button className="btn-icon" aria-label="Undo" onClick={undo}>
              <Icon name="undo" />
            </button>
          )}
        </div>
        <Menu
          buttonClass="-mr-3"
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
      <div className="mt-1 mb-2">
        {steps.length > 0 ? (
          <Totals steps={steps} />
        ) : (
          <p className="text-soft">Add an exercise to get going</p>
        )}
      </div>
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
          <div className="relative">
            <input
              aria-label="Describe a change"
              className={`field min-h-12! ${text.trim() ? "pr-28!" : ""}`}
              placeholder="Ask for a change, like: add a warm-up"
              maxLength={8000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {text.trim() && (
              <button className="btn btn-main absolute top-1 right-1 min-h-10! px-4!">
                Change
              </button>
            )}
          </div>
        )}
        {!parser.busy && <GuestTries editing className="mt-2" />}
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

      <BottomBar>
        <button
          className="btn btn-line"
          disabled={!dirty && draft.savedId !== null}
          onClick={() => onSave(false)}
        >
          {!dirty && draft.savedId ? "Saved" : "Save"}
        </button>
        <button
          className="btn btn-go flex-1 text-lg"
          disabled={steps.length === 0 || parser.busy}
          onClick={start}
        >
          <Icon name="play" size={20} /> Start
        </button>
      </BottomBar>
    </Page>
  );
}
