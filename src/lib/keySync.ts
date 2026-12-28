/**
 * The OpenRouter key goes with the account: connected on one device, it is there on
 * all of them. The device keeps a copy, which is what the app uses, so nothing waits.
 */
import { getApiKey, hasGift, keepApiKey, lookingForKey } from "./openrouter";
import { supabase, must } from "./supabase";

/** What the account had the last time this device knew: "" for none, missing if it was never asked. */
const mark = (userId: string) => `gentag.keySynced.${userId}`;
const read = (userId: string) => {
  try {
    return localStorage.getItem(mark(userId));
  } catch {
    return null;
  }
};
const write = (userId: string, value: "yes" | "changed" | "") => {
  try {
    localStorage.setItem(mark(userId), value);
  } catch {}
};

export type Decision = "take" | "send" | "forget" | "nothing";
/**
 * `known`: what this device noted last. A key nobody has sent yet goes to the account;
 * one the account no longer has was disconnected on another device.
 */
export function decide(mine: string | null, theirs: string | null, known: string | null): Decision {
  if (known === "changed") return mine === theirs ? "nothing" : "send";
  if (theirs) return theirs === mine ? "nothing" : "take";
  if (!mine) return "nothing";
  return known === "yes" ? "forget" : "send";
}

let account: string | null = null;
/** Something typed while the answer was on its way has the last word. */
let turn = 0;

const send = async (userId: string, key: string | null, mine: number) => {
  must(await supabase.rpc("save_ai_key", { p_key: key }));
  if (mine === turn) write(userId, key ? "yes" : "");
};

/** On opening the app: both ends agree on which key there is. */
export function syncApiKey(userId: string) {
  account = userId;
  const mine = ++turn;
  lookingForKey((async () => {
    const theirs = must(await supabase.rpc("my_ai_key")) as string | null;
    if (mine !== turn) return;
    const own = hasGift() ? null : getApiKey();
    const what = decide(own, theirs, read(userId));
    if (what === "send") return send(userId, own, mine);
    if (what === "take") keepApiKey(theirs);
    if (what === "forget") keepApiKey(null);
    write(userId, theirs ? "yes" : "");
  })());
}

/** Here at once, and in the account as soon as it can be: if it fails, the next time the app opens. */
export function saveApiKey(key: string | null) {
  keepApiKey(key);
  if (!account) return;
  write(account, "changed");
  void send(account, key?.trim() || null, ++turn).catch(() => {});
}
