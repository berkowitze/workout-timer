import { useEffect, useState } from "react";
import { api, type ExerciseMatch } from "../lib/api";
import { getYoutubeEmbed } from "../lib/youtube";
import { Dialog } from "./Dialog";

const known = new Map<string, ExerciseMatch | null>();

/** Library entries for these exercise names. Looked up once each, quietly. */
// eslint-disable-next-line react-refresh/only-export-components
export function useMatches(names: string[]): (name: string) => ExerciseMatch | null {
  const [, refresh] = useState(0);
  const wanted = [...new Set(names.map((n) => n.trim().toLowerCase()))].filter(
    (n) => n && n.length <= 200 && !known.has(n)
  );
  const key = wanted.slice(0, 60).join("\n");
  useEffect(() => {
    if (!key) return;
    const timer = window.setTimeout(() => {
      const batch = key.split("\n");
      api
        .matchExercises(batch)
        .then((found) => {
          batch.forEach((n) => known.set(n, found[n] ?? null));
          refresh((n) => n + 1);
        })
        .catch(() => {}); // an extra; nothing to say if it is not there
    }, 800);
    return () => window.clearTimeout(timer);
  }, [key]);
  return (name) => {
    const match = known.get(name.trim().toLowerCase());
    return match && (match.description || match.video_url) ? match : null;
  };
}

export function HowToDialog({ match, onClose }: { match: ExerciseMatch; onClose: () => void }) {
  const video = match.video_url ? getYoutubeEmbed(match.video_url) : null;
  return (
    <Dialog title={match.name} onClose={onClose}>
      {video && (
        <iframe
          src={video.embedUrl}
          title={`${match.name} video`}
          className={`mb-4 w-full rounded-lg ${video.isShort ? "mx-auto aspect-[9/16] max-w-64" : "aspect-video"}`}
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      )}
      {!video && match.video_url && /^https?:/.test(match.video_url) && (
        <p className="mb-4">
          <a className="link font-semibold" href={match.video_url} target="_blank" rel="noreferrer">
            Watch a video
          </a>
        </p>
      )}
      {match.description && <p className="whitespace-pre-line">{match.description}</p>}
    </Dialog>
  );
}
