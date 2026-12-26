/**
 * Connecting an OpenRouter account with a button, instead of copying a key.
 * They ask the learner, and send them back with a code that only this browser
 * can turn into a key: see openrouter.ai/docs/guides/overview/auth/oauth.
 */
import { setApiKey } from "./openrouter";
import { tr } from "./i18n";

const PENDING = "gentag.connect";
/** Dollars: a ceiling people see and can change before accepting. */
const LIMIT = 5;

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const secret = () => base64url(crypto.getRandomValues(new Uint8Array(48)));

type Pending = { verifier: string; state: string; from: string };

export async function authUrl(verifier: string, state: string, callback: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const params = new URLSearchParams({
    callback_url: callback, code_challenge: base64url(hash), code_challenge_method: "S256",
    key_label: "Gentag", limit: String(LIMIT), state,
  });
  return `https://openrouter.ai/auth?${params}`;
}

export async function startConnect(from: string) {
  const pending: Pending = { verifier: secret(), state: secret(), from };
  sessionStorage.setItem(PENDING, JSON.stringify(pending));
  location.assign(await authUrl(pending.verifier, pending.state, `${location.origin}/connect`));
}

/** Back from OpenRouter: gets the key, and says where the learner was. */
export async function finishConnect(search: string): Promise<string> {
  const saved = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  const pending = saved ? (JSON.parse(saved) as Pending) : null;
  const params = new URLSearchParams(search);
  const code = params.get("code");
  if (!pending || !code || params.get("state") !== pending.state) throw new Error(tr("connect.failed"));
  const res = await fetch("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: pending.verifier, code_challenge_method: "S256" }),
  });
  const { key } = res.ok ? await res.json() : { key: null };
  if (!key) throw new Error(tr("connect.failed"));
  setApiKey(key);
  return pending.from;
}
