// Tells us when the app crashes in someone's browser, which no server log would show.

const MAX_REPORTS = 3; // a page, so a crash in a loop is not reported forever

/** Things that are not our bugs, or that nothing can be done about. */
const IGNORE = [
  /^Script error\.?$/, // another site's script, with the details withheld
  /ResizeObserver loop/,
  /dynamically imported module|Importing a module script failed/, // offline, or a new release
];

export function shouldReport(error: { name?: string; message: string; stack?: string }): boolean {
  if (error.name === "AbortError" || !error.message) return false;
  if (/(chrome|moz|safari-web)-extension:\/\//.test(error.stack ?? "")) return false;
  return !IGNORE.some((pattern) => pattern.test(error.message));
}

export function watchForCrashes(): void {
  const seen = new Set<string>();
  const report = (thrown: unknown, fallback = "") => {
    const error =
      thrown instanceof Error || thrown instanceof DOMException
        ? { name: thrown.name, message: thrown.message, stack: thrown.stack }
        : { message: fallback || String(thrown) };
    if (!shouldReport(error) || seen.has(error.message) || seen.size >= MAX_REPORTS) return;
    seen.add(error.message);
    void fetch("/api/client-errors", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      // The path without what follows it: a password reset link keeps its secret there.
      body: JSON.stringify({
        message: error.name ? `${error.name}: ${error.message}` : error.message,
        stack: error.stack ?? "",
        page: window.location.pathname,
      }),
    }).catch(() => {});
  };
  window.addEventListener("error", (e) => report(e.error, e.message));
  window.addEventListener("unhandledrejection", (e) => report(e.reason));
}
