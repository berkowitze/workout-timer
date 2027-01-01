/** crypto.randomUUID only exists on https and localhost, not on a phone testing over LAN. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** Identifies a returning guest so their runs can be moved into an account later. */
export function guestId(): string {
  const key = "anonymous_id"; // same key as earlier versions, so old runs still match
  try {
    let id = localStorage.getItem(key);
    if (!id) localStorage.setItem(key, (id = newId()));
    return id;
  } catch {
    return newId();
  }
}
