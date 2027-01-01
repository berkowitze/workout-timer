import { updateSettings, useSettings } from "../lib/settings";
import { playNow, unlockAudio } from "../timer/sound";
import { say, unlockSpeech } from "../timer/speech";
import { Dialog } from "./Dialog";

function Toggle({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="font-semibold">{label}</span>
        {hint && <span className="block text-soft">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="size-6 shrink-0 accent-work"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  return (
    <Dialog title="Sound and timer" onClose={onClose}>
      <div className="space-y-5">
        <div>
          <label className="block">
            <span className="font-semibold">Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              className="mt-1 h-11 w-full accent-work"
              value={settings.volume}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
            />
          </label>
          <button
            className="btn btn-line"
            onClick={() => {
              unlockAudio();
              unlockSpeech();
              playNow("work");
              window.setTimeout(() => say("Push-ups, 30 seconds"), 600);
            }}
          >
            Play a test sound
          </button>
        </div>
        <Toggle
          label="Say each exercise out loud"
          on={settings.voice}
          onChange={(voice) => updateSettings({ voice })}
        />
        {"vibrate" in navigator && (
          <Toggle
            label="Vibrate when the exercise changes"
            on={settings.vibrate}
            onChange={(vibrate) => updateSettings({ vibrate })}
          />
        )}
        {"audioSession" in navigator && (
          <Toggle
            label="Play sounds in silent mode"
            hint="Pauses any music that's playing"
            on={settings.overrideSilent}
            onChange={(overrideSilent) => updateSettings({ overrideSilent })}
          />
        )}
        <label className="flex items-center justify-between gap-4">
          <span className="font-semibold">Get ready countdown</span>
          <select
            className="field w-auto!"
            value={settings.getReady}
            onChange={(e) => updateSettings({ getReady: Number(e.target.value) })}
          >
            <option value={0}>Off</option>
            {[3, 5, 10, 15, 30].map((s) => (
              <option key={s} value={s}>
                {s} seconds
              </option>
            ))}
          </select>
        </label>
      </div>
    </Dialog>
  );
}
