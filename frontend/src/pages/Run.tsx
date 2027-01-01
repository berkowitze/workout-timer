import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { requireSignIn, useUser } from "../lib/auth";
import { settingsStore, updateSettings, useSettings } from "../lib/settings";
import { formatAmount, formatClock, formatSeconds, stepName, type Step } from "../lib/workout";
import {
  begin,
  controls,
  end,
  remainingMs,
  sessionSteps,
  useSession,
  workoutMs,
} from "../timer/session";
import { Buddy } from "../ui/Buddy";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Orb } from "../ui/Orb";
import { Ribbon } from "../ui/Ribbon";
import { SettingsDialog } from "../ui/SettingsDialog";
import { useSwipe } from "../ui/useSwipe";

let volumeBeforeMute = 0.8;
function toggleMute() {
  const { volume } = settingsStore.get();
  if (volume > 0) volumeBeforeMute = volume;
  updateSettings({ volume: volume > 0 ? 0 : volumeBeforeMute });
}

function roundsText(step: Step): string {
  return step.rounds
    .filter((r) => r.of > 1)
    .map((r) => `Round ${r.round} of ${r.of}`)
    .join(", ");
}

function describe(step: Step): string {
  const ex = step.exercise;
  if (ex.type === "numeric")
    return ex.count === undefined ? `Max ${ex.name}` : `${formatAmount(ex)} ${ex.name}`;
  return `${stepName(ex)}, ${formatSeconds(ex.duration)}`;
}

export default function Run() {
  const session = useSession();
  const navigate = useNavigate();
  const { volume } = useSettings();
  const [leaving, setLeaving] = useState(false);
  const [settings, setSettings] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const run = session?.run;
  const busy = leaving || settings;
  const swipe = useSwipe(controls.next, controls.back);

  // The engine owns the time; this only shows it. The orb draws itself every frame,
  // and React re-renders only when a number on screen would change.
  useEffect(() => {
    if (!run) return;
    let frame = 0;
    let shown = -1;
    const draw = () => {
      const t = Date.now();
      const left = remainingMs(run, t);
      const second =
        left === null
          ? Math.floor((run.base + (run.anchor ? t - run.anchor : 0)) / 1000)
          : Math.ceil(left / 1000);
      if (second !== shown) {
        shown = second;
        setNow(t);
      }
      if (run.status === "running") frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [run]);

  useEffect(() => {
    if (busy || !run || run.status === "done") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const onButton = e.target instanceof HTMLButtonElement;
      if (e.key === " " && !onButton) controls.toggle();
      else if (e.key === "Enter" && !onButton && remainingMs(run, Date.now()) === null)
        controls.next();
      else if (e.key === "ArrowRight") controls.next();
      else if (e.key === "ArrowLeft") controls.previous();
      else if (e.key === "m") toggleMute();
      else if (e.key === "Escape") {
        controls.pause();
        setLeaving(true);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, run]);

  if (!session || !run) return <Navigate to="/" replace />;
  const steps = sessionSteps();
  if (run.status === "done") return <Finished />;

  const ready = run.index < 0;
  const step = steps[Math.max(0, run.index)];
  const ex = step.exercise;
  const counted = !ready && ex.type === "numeric";
  const paused = run.status === "paused";
  const upNext = ready ? step : steps[run.index + 1];
  const left = remainingMs(run, now);
  const seconds = Math.ceil((left ?? 0) / 1000);
  const big = counted
    ? ex.count === undefined
      ? "Max"
      : `${ex.count}`
    : seconds < 60
      ? `${seconds}`
      : formatClock(seconds);
  const closing = !counted && !paused && seconds >= 1 && seconds <= 3;
  const tone = ready
    ? "ready"
    : ex.type === "timed"
      ? "work"
      : ex.type === "numeric"
        ? "reps"
        : "rest";

  return (
    <div className="run fixed inset-0 flex flex-col overflow-hidden" data-tone={tone}>
      <header className="relative z-10 flex items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          className="btn-icon"
          aria-label="Stop workout"
          onClick={() => {
            controls.pause();
            setLeaving(true);
          }}
        >
          <Icon name="close" />
        </button>
        <div className="min-w-0 flex-1">
          <Ribbon steps={steps} at={run.index} mono height={12} />
        </div>
        <button
          className="btn-icon"
          aria-label={volume > 0 ? "Mute" : "Unmute"}
          onClick={toggleMute}
        >
          <Icon name={volume > 0 ? "sound" : "mute"} />
        </button>
        <button
          className="btn-icon"
          aria-label="Sound and timer settings"
          onClick={() => {
            controls.pause();
            setSettings(true);
          }}
        >
          <Icon name="settings" />
        </button>
      </header>

      {/* Everything but the footer is one big target, for sweaty hands. The buttons below do
          the same. Swiping sideways changes exercise. */}
      <div
        className="run-body min-h-0 flex-1 cursor-pointer text-center select-none"
        onClick={counted && !paused ? controls.next : controls.toggle}
        {...swipe}
      >
        <div className="run-title relative z-10 px-5 pt-3">
          <p className="min-h-7 text-xl font-semibold">
            {paused ? "Paused" : ready ? "" : roundsText(step)}
          </p>
          <h1
            className="display mx-auto mt-1 max-w-[22ch] text-[clamp(2.75rem,12vmin,6rem)] break-words"
            aria-live="polite"
          >
            {ready ? "Get ready" : stepName(ex)}
          </h1>
        </div>
        <div className="run-orb">
          <Orb run={run} tone={tone}>
            <p
              key={closing ? seconds : "steady"}
              className={`num ${closing ? "closing" : ""}`}
              style={{
                fontSize: `${Math.min(60, (big === "Max" ? 140 : 175) / big.length)}cqw`,
                opacity: paused ? 0.6 : 1,
              }}
              aria-label={counted ? formatAmount(ex) : `${seconds} seconds left`}
            >
              {big}
            </p>
            {counted && ex.unit && <p className="text-[max(1.25rem,8cqw)] font-bold">{ex.unit}</p>}
          </Orb>
        </div>
        {!ready && ex.type !== "rest" && ex.instruction && (
          <p className="run-note relative z-10 mx-auto max-h-[16dvh] max-w-prose overflow-auto px-5 pb-2 text-xl whitespace-pre-line">
            {ex.instruction}
          </p>
        )}
        <footer
          className="run-foot relative z-10 cursor-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="mb-3 min-h-14 text-center text-xl">
            {upNext ? (
              <>
                Next <strong className="block font-bold">{describe(upNext)}</strong>
              </>
            ) : (
              <strong>Last one</strong>
            )}
          </p>
          <div className="mx-auto flex max-w-md items-center justify-center gap-2">
            <button
              className="ctl flex size-14 shrink-0 items-center justify-center rounded-full"
              aria-label="Previous"
              onClick={controls.previous}
            >
              <Icon name="previous" />
            </button>
            {counted && !paused ? (
              <button
                className="ctl ctl-main btn h-18 min-w-0 flex-1 px-3! text-2xl"
                onClick={controls.next}
              >
                <Icon name="check" /> Done
              </button>
            ) : (
              <button
                className="ctl ctl-main btn h-18 min-w-0 flex-1 px-3! text-2xl"
                onClick={controls.toggle}
              >
                <Icon name={paused ? "play" : "pause"} /> {paused ? "Resume" : "Pause"}
              </button>
            )}
            {counted ? (
              <button
                className="ctl flex size-14 shrink-0 items-center justify-center rounded-full"
                aria-label={paused ? "Skip" : "Pause"}
                onClick={paused ? controls.next : controls.pause}
              >
                <Icon name={paused ? "next" : "pause"} />
              </button>
            ) : (
              <>
                {!ready && (
                  <button
                    className="ctl flex h-14 shrink-0 items-center justify-center rounded-full px-4 font-bold"
                    onClick={() => controls.addTime(15)}
                  >
                    +15s
                  </button>
                )}
                <button
                  className="ctl flex size-14 shrink-0 items-center justify-center rounded-full"
                  aria-label="Skip"
                  onClick={controls.next}
                >
                  <Icon name="next" />
                </button>
              </>
            )}
          </div>
        </footer>
      </div>

      {leaving && (
        <Dialog title="Stop this workout?" onClose={() => setLeaving(false)}>
          <p className="mb-5">It's paused. What you've done so far stays in your history.</p>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-main"
              onClick={() => {
                setLeaving(false);
                controls.toggle();
              }}
            >
              Keep going
            </button>
            <button
              className="btn btn-line"
              onClick={() => {
                void navigate("/");
                end();
              }}
            >
              Stop workout
            </button>
          </div>
        </Dialog>
      )}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </div>
  );
}

function Finished() {
  const session = useSession();
  const user = useUser();
  const navigate = useNavigate();
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    void import("canvas-confetti").then(({ default: confetti }) =>
      confetti({
        particleCount: 140,
        spread: 100,
        origin: { y: 0.7 },
        colors: ["#2340e8", "#c93a14", "#0a7a5b", "#ffc21a", "#ffffff"],
      })
    );
  }, []);
  if (!session) return null;
  const steps = sessionSteps();
  const { name, exercises, workoutId, run } = session;
  return (
    <div
      className="run fixed inset-0 flex flex-col items-center overflow-auto p-6 text-center [justify-content:safe_center]"
      data-tone="done"
    >
      {/* Side by side on a phone on its side, so the buttons stay on screen. */}
      <div className="flex flex-col items-center gap-2 [@media(max-height:500px)]:flex-row">
        <Buddy move="jumpingJack" className="size-[min(7rem,18dvh)] text-work" />
        <h1 className="display text-6xl">Done</h1>
      </div>
      <p className="mt-2 text-2xl">{name}</p>
      <p className="num my-6 text-[min(34vw,30dvh)] [@media(max-height:500px)]:my-3">
        {formatClock(workoutMs(run, run.before) / 1000)}
      </p>
      <div className="w-full max-w-sm">
        <Ribbon steps={steps} at={steps.length} mono height={14} />
      </div>
      <div className="mt-8 flex flex-wrap justify-center gap-3 [@media(max-height:500px)]:mt-4">
        <button
          className="ctl ctl-main btn text-lg"
          onClick={() => {
            void navigate("/");
            end();
          }}
        >
          Finish
        </button>
        <button className="ctl btn text-lg" onClick={() => begin({ name, exercises, workoutId })}>
          Go again
        </button>
      </div>
      {!user && (
        <button
          className="link mt-6 min-h-11 text-lg"
          onClick={() => void requireSignIn("Keep your workout history")}
        >
          Sign in to keep this in your history
        </button>
      )}
    </div>
  );
}
