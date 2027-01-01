// Tells our own server that someone arrived and from where. What is sent is described on
// the privacy page (pages/Privacy.tsx), so change both together.

import { guestId } from "./id";

export interface Arrival {
  from?: string;
  referrer?: string;
  workout_id?: string;
}

/** Only ever the other site's name, never which page of it. */
export function arrival(url: string, referrer: string): Arrival {
  const { pathname, searchParams } = new URL(url);
  const from = searchParams.get("from");
  const workout = /^\/w\/([^/]+)/.exec(pathname)?.[1];
  let host = "";
  try {
    host = new URL(referrer).hostname;
  } catch {
    // Typed in, or opened from an app that does not say.
  }
  return {
    ...(from ? { from } : {}),
    ...(host ? { referrer: host } : {}),
    ...(workout ? { workout_id: workout } : {}),
  };
}

function optedOut(): boolean {
  const { globalPrivacyControl } = navigator as { globalPrivacyControl?: boolean };
  return globalPrivacyControl === true || navigator.doNotTrack === "1";
}

const today = () => new Date().toISOString().slice(0, 10);

/** Call before the app starts, while the address is still the one they opened. */
export function recordVisits(): void {
  const first = arrival(window.location.href, document.referrer);
  if (first.from) {
    // Or it would be copied along with the address, and count the next person wrongly.
    const url = new URL(window.location.href);
    url.searchParams.delete("from");
    window.history.replaceState(window.history.state, "", url);
  }
  if (optedOut()) return;

  let sentOn = "";
  const send = (body: Arrival) => {
    sentOn = today();
    void fetch("/api/visits", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, anonymous_id: guestId() }),
    }).catch(() => {});
  };
  send(first);
  // On a phone the page can stay open for days, so coming back to it counts too.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && sentOn !== today()) send({});
  });
}
