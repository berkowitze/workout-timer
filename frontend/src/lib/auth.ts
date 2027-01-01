import { api, ApiError, setSignedOutHandler, type User } from "./api";
import { forgetSaved, getDraft } from "./draft";
import { guestId } from "./id";
import { createStore, useStore } from "./store";

// The cookie is the real credential and JavaScript cannot see it. This is a remembered
// copy of who it belongs to, so the page opens signed in and stays that way offline.
const userStore = createStore<User | null>(null, { key: "countdown.user" });

interface Ask {
  reason: string;
  resolve: (signedIn: boolean) => void;
}
const askStore = createStore<Ask | null>(null);

export const useUser = () => useStore(userStore);
export const currentUser = () => userStore.get();

// How many times a guest can still build from text. Null until the server has said.
// Only for showing: the server does the counting.
const guestTriesStore = createStore<number | null>(null, { key: "countdown.guest_tries" });
export const useGuestTries = () => useStore(guestTriesStore);
export const setGuestTries = (left: number) => guestTriesStore.set(left);
export const useAuthAsk = () => useStore(askStore);

setSignedOutHandler(() => userStore.set(null));
try {
  localStorage.removeItem("auth_token"); // tokens from the previous version
  localStorage.removeItem("is_admin");
} catch {
  // Storage blocked.
}

// Bumped by every sign-in and sign-out, so an older answer cannot overrule them.
let epoch = 0;

function signedIn(user: User): void {
  epoch++;
  userStore.set(user);
  api.claimRuns(guestId()).catch(() => {});
}

/** Ask the server who we are. Only a definite answer changes anything. */
export async function refreshUser(): Promise<User | null> {
  const before = userStore.get();
  const asked = epoch;
  try {
    const { user } = await api.me();
    if (asked !== epoch) return userStore.get();
    if (user && user.id !== before?.id) signedIn(user);
    else if (!user) userStore.set(null);
    else userStore.set(user);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
  }
  return userStore.get();
}

export async function signIn(
  mode: "login" | "register",
  email: string,
  password: string
): Promise<void> {
  const { user } = await api[mode](email, password);
  signedIn(user);
}

/** Also signs in. `token` is from the emailed link. */
export async function resetPassword(token: string, password: string): Promise<void> {
  const { user } = await api.resetPassword(token, password);
  signedIn(user);
}

export async function signOut(): Promise<void> {
  await api.logout();
  epoch++;
  userStore.set(null);
}

/** `email` is what was typed to confirm it. */
export async function deleteAccount(email: string): Promise<void> {
  await api.deleteAccount(email);
  epoch++;
  userStore.set(null);
  // What is on the board stays, as a workout that has not been saved.
  const { savedId } = getDraft();
  if (savedId) forgetSaved(savedId);
}

/** Resolves true once signed in, or false if the person closes the dialog. */
export function requireSignIn(reason: string): Promise<boolean> {
  if (userStore.get()) return Promise.resolve(true);
  return new Promise((resolve) => askStore.set({ reason, resolve }));
}

export function answerAsk(result: boolean): void {
  const ask = askStore.get();
  askStore.set(null);
  ask?.resolve(result);
}

// Signing in with Google leaves the page, so whatever was being done is set aside first
// and picked up on return. The workout itself is already saved in the draft.
export type Pending = { kind: "parse"; text: string } | { kind: "save"; share: boolean };
const PENDING_KEY = "countdown.pending";
let pending: Pending | null = null;

export function setPending(action: Pending | null): void {
  pending = action;
}

export function goToGoogle(next = window.location.pathname): void {
  if (pending) sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  window.location.href = `/api/auth/google/login?next=${encodeURIComponent(next)}`;
}

export function takePending(): Pending | null {
  const raw = sessionStorage.getItem(PENDING_KEY);
  sessionStorage.removeItem(PENDING_KEY);
  try {
    return raw ? (JSON.parse(raw) as Pending) : null;
  } catch {
    return null;
  }
}
