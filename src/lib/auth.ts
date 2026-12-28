import { useSyncExternalStore } from "react";
import { tr, type Key } from "./i18n";

/** The problems people run into when signing in, in their language. The rest, as they come. */
const KNOWN: Record<string, Key> = {
  invalid_credentials: "login.wrong",
  user_already_exists: "login.exists",
  email_exists: "login.exists",
  email_not_confirmed: "login.confirm",
  weak_password: "login.weak",
  same_password: "password.same",
  over_request_rate_limit: "login.slow",
  over_email_send_rate_limit: "login.slow",
  email_address_not_authorized: "password.noMail",
};

export function authText(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code && KNOWN[code]) return tr(KNOWN[code]);
  const said = String((e as Error)?.message ?? e);
  // The database refuses sign-ups without a valid code.
  if (/database error/i.test(said)) return tr("login.badInvite");
  if (/failed to fetch|load failed|networkerror|timed out|timeout/i.test(said)) return tr("err.offline");
  return said;
}

/** Why the app has just sent someone back to the door: nobody should have to guess. */
let turnedAway: Key | null = null;
const listeners = new Set<() => void>();
export function turnAway(why: Key | null) {
  turnedAway = why;
  listeners.forEach((f) => f());
}
export const useTurnedAway = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => turnedAway, () => null);
