export interface YoutubeEmbed {
  embedUrl: string;
  /** Shorts are vertical, so the frame has to be too. */
  isShort: boolean;
}

export function getYoutubeEmbed(url: string): YoutubeEmbed | null {
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|(shorts)\/|embed\/)|youtu\.be\/)([\w-]+)/
  );
  if (!match) return null;
  return {
    embedUrl: `https://www.youtube-nocookie.com/embed/${match[2]}?modestbranding=1&rel=0&iv_load_policy=3`,
    isShort: match[1] === "shorts",
  };
}
