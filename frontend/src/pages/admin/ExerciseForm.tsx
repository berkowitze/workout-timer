import { useState, type FormEvent } from "react";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import type { ExerciseInput } from "./api";

export default function ExerciseForm({
  title,
  initial,
  onClose,
  onSave,
}: {
  title: string;
  initial?: Partial<ExerciseInput>;
  onClose: () => void;
  onSave: (input: ExerciseInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [aliases, setAliases] = useState(initial?.aliases ?? []);
  const [alias, setAlias] = useState("");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [video, setVideo] = useState(initial?.video_url ?? "");
  const [equipment, setEquipment] = useState(initial?.needs_equipment ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const addAlias = () => {
    const next = alias.trim();
    if (next && !aliases.some((a) => a.toLowerCase() === next.toLowerCase()))
      setAliases([...aliases, next]);
    setAlias("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave({
        name: name.trim(),
        aliases,
        description: description.trim() || null,
        video_url: video.trim() || null,
        needs_equipment: equipment,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    <Dialog title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <label className="block font-bold">
          Name
          <input
            className="field mt-1 font-normal"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div>
          <label className="block font-bold">
            Aliases
            <input
              className="field mt-1 font-normal"
              placeholder="Type another spelling, press Enter"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              onBlur={addAlias}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                addAlias();
              }}
            />
          </label>
          <ul className="mt-2 flex flex-wrap gap-2">
            {aliases.map((a) => (
              <li key={a} className="flex items-center rounded-full bg-board pl-4">
                {a}
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={`Remove alias ${a}`}
                  onClick={() => setAliases(aliases.filter((other) => other !== a))}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <label className="block font-bold">
          Description
          <textarea
            className="field mt-1 py-2 font-normal"
            rows={3}
            placeholder="Short how-to shown with the exercise"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="block font-bold">
          Video URL
          <input
            className="field mt-1 font-normal"
            inputMode="url"
            placeholder="https://www.youtube.com/..."
            value={video}
            onChange={(e) => setVideo(e.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-3 font-bold">
          <input
            type="checkbox"
            className="size-5 accent-work"
            checked={equipment}
            onChange={(e) => setEquipment(e.target.checked)}
          />
          Needs equipment
        </label>
        {error && (
          <p role="alert" className="font-semibold text-danger">
            {error}
          </p>
        )}
        <button className="btn btn-main w-full" disabled={saving || !name.trim()}>
          {saving ? "Saving" : "Save exercise"}
        </button>
      </form>
    </Dialog>
  );
}
