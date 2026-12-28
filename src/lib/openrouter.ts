/**
 * Minimal OpenRouter client. Runs in the browser with the user's own key. The key
 * goes with their account (encrypted, see `keySync.ts`) and a copy stays on each
 * device, one per account: whoever signs in next doesn't spend someone else's.
 */

import { tr } from "./i18n";
import { language } from "./languages";
import { compress, fromPcm, tidy } from "./speech";
import { track } from "./track";

/** Another address only to try things out, with something in between that holds the key. */
const BASE = process.env.NEXT_PUBLIC_OPENROUTER_URL ?? "https://openrouter.ai/api/v1";
const KEY_STORAGE = "gentag.openrouterKey";

/** The one that came with their invitation. Only in memory: the database gives it again. */
let gift: string | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
export const onApiKey = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

let account: string | null = null;
/** For a browser that doesn't let anything be stored: at least until it is closed. */
let unsaved: string | null = null;
export function keysOf(userId: string) {
  if (account !== userId) unsaved = null;
  account = userId;
  try {
    // It used to be one for the whole device.
    const old = localStorage.getItem(KEY_STORAGE);
    if (old) localStorage.setItem(`${KEY_STORAGE}.${userId}`, old);
    localStorage.removeItem(KEY_STORAGE);
  } catch {}
  tell();
}

function ownKey(): string | null {
  if (!account) return null;
  try {
    return localStorage.getItem(`${KEY_STORAGE}.${account}`) ?? unsaved;
  } catch {
    return unsaved;
  }
}

/** Theirs, if they have one; if not, the one they were given. */
export const getApiKey = (): string | null => ownKey() ?? gift;
export const hasGift = () => !ownKey() && !!gift;

export function setGift(key: string | null) {
  gift = key;
  tell();
}

/** Only on this device. To change it everywhere, see `keySync.ts`. */
export function keepApiKey(key: string | null) {
  if (!account) return;
  try {
    if (key) localStorage.setItem(`${KEY_STORAGE}.${account}`, key.trim());
    else localStorage.removeItem(`${KEY_STORAGE}.${account}`);
    unsaved = null;
  } catch {
    unsaved = key?.trim() || null;
  }
  tell();
}

let looking: Promise<unknown> | null = null;
/** While the account is being asked for its key, nobody can say there is none. */
export function lookingForKey(search: Promise<unknown>) {
  const mine = search.catch(() => {}).finally(() => {
    if (looking === mine) looking = null;
  });
  looking = mine;
}
/** The key, waiting for the account to answer on a device that doesn't have it yet. */
export async function findApiKey(): Promise<string | null> {
  if (!getApiKey()) await looking;
  return getApiKey();
}

let missing = () => {};
/** Who explains what is needed when something asks for the AI and there is no key. */
export function whenNoKey(explain: () => void) {
  missing = explain;
  return () => {
    missing = () => {};
  };
}

/** Whether there is a key. If not, it explains why one is needed: better now than after choosing, cutting and waiting. */
export function askForKey(): boolean {
  // Still finding out: asking for one now would be asking twice.
  if (getApiKey() || looking) return true;
  missing();
  return false;
}

/** Making a picture can take a minute. Nothing should take more than this. */
const TIMEOUT_MS = 120_000;
const WAITS_MS = [2_000, 5_000, 12_000, 25_000, 40_000];
/**
 * They set aside the most a request could cost until it ends. With little credit,
 * several at once may not fit, which is a matter of waiting, or not even a single
 * one, and then it is no use asking again.
 */
const onlyBusy = async (res: Response) => res.status === 402 && /in.flight/i.test(await res.clone().text());
/** There is credit, but less than they want to set aside for this. Something cheaper may fit. */
export class TooDear extends Error {}
/** Far more than any answer needs. Without it they set aside the most the model could ever write. */
const MAX_TOKENS = 16_000;
/** What it is used for, how it went and what it cost: never what was said. */
type Use = "chat" | "image" | "speech" | "listen";

/** Every request goes through here. Too many at once, or a hiccup, only means waiting a little. */
async function ask(use: Use, path: string, body: Record<string, unknown>, patience = WAITS_MS.length): Promise<Response> {
  const key = await findApiKey();
  if (!key) {
    missing();
    throw new Error(tr("err.noKey"));
  }
  const started = Date.now();
  const done = (ok: boolean, status: number) => track("ai", { use, model: String(body.model), ok, status, ms: Date.now() - started });
  for (let tries = 0; ; tries++) {
    const res = await fetch(`${BASE}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((e) => {
      done(false, 0);
      throw e;
    });
    if (res.ok) {
      done(true, res.status);
      return res;
    }
    if (tries < patience && (res.status === 429 || res.status >= 502 || (await onlyBusy(res)))) {
      await new Promise((r) => setTimeout(r, WAITS_MS[tries] * (0.7 + Math.random() * 0.6)));
      continue;
    }
    done(false, res.status);
    return fail(res);
  }
}

/** In words anyone can act on. What OpenRouter says is for whoever looks into it. */
async function fail(res: Response): Promise<never> {
  const said = (await res.text().catch(() => "")).slice(0, 1000);
  console.warn("OpenRouter", res.status, said);
  if (res.status === 401) throw new Error(tr("err.badKey"));
  if (res.status === 402 && said.includes("weight_exceeds_budget")) throw new TooDear(tr("err.lowCredit"));
  if (res.status === 402 && /in.flight/i.test(said)) throw new TooDear(tr("err.busy"));
  if ((res.status === 402 || res.status === 403) && said.includes("openrouter_key_limit")) throw new Error(tr("err.keyLimit"));
  if (res.status === 402) throw new Error(tr("err.noCredit"));
  if (res.status === 403 && /limit/i.test(said)) throw new Error(tr("err.keyLimit"));
  if (res.status === 429 || res.status >= 500) throw new Error(tr("err.busy"));
  throw new Error(tr("err.refused"));
}

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
};

export async function chat(model: string, messages: ChatMessage[], opts: { temperature?: number } = {}) {
  const res = await ask("chat", "chat/completions", { model, messages, temperature: opts.temperature ?? 0.4, max_tokens: MAX_TOKENS });
  const data = await res.json();
  return (data.choices?.[0]?.message?.content ?? "") as string;
}

/** Chat with a JSON schema; returns the parsed object. */
export async function chatJSON<T>(
  model: string,
  messages: ChatMessage[],
  schemaName: string,
  schema: Record<string, unknown>,
): Promise<T> {
  const res = await ask("chat", "chat/completions", {
    model,
    messages,
    temperature: 0.3,
    max_tokens: MAX_TOKENS,
    response_format: { type: "json_schema", json_schema: { name: schemaName, strict: true, schema } },
  });
  const data = await res.json();
  const content: string = data.choices?.[0]?.message?.content ?? "";
  // Some models wrap JSON in code fences despite the schema; strip them.
  const cleaned = content.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error(tr("err.answer"));
  }
}

/** Generates one image and returns it as a Blob. */
export async function generateImage(model: string, prompt: string): Promise<Blob> {
  const res = await ask("image", "images", { model, prompt, aspect_ratio: "1:1", n: 1 });
  const data = await res.json();
  const img = data.data?.[0];
  if (!img) throw new Error(tr("err.answer"));
  if (img.b64_json) {
    const bytes = Uint8Array.from(atob(img.b64_json), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: img.media_type ?? "image/png" });
  }
  if (img.url) {
    const r = await fetch(img.url);
    return await r.blob();
  }
  throw new Error(tr("err.answer"));
}

export type Speaker = { model: string; voice: string };

/** Says something in a language, ready to keep. `patience`: how many times to wait if they are busy. */
export async function textToSpeech({ model, voice }: Speaker, input: string, lang: string, patience?: number): Promise<{ blob: Blob; ext: string }> {
  // Google only sends bare samples, and a lone word gives it no clue of its language: "man" could be English.
  const google = model.startsWith("google/");
  const { english } = language(lang);
  const res = await ask("speech", "audio/speech", {
    model,
    input,
    voice: voice || undefined,
    response_format: google ? "pcm" : "mp3",
    ...(google && { instructions: `Speak in ${english} (${lang}), clearly, as a native ${english} speaker.` }),
  }, patience);
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) return ready(await res.arrayBuffer(), google);
  const data = await res.json();
  if (data.url) return ready(await (await fetch(data.url)).arrayBuffer(), google);
  if (data.audio) return ready(Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0)).buffer, google);
  throw new Error(tr("err.answer"));
}

async function ready(sound: ArrayBuffer, bare: boolean): Promise<{ blob: Blob; ext: string }> {
  if (sound.byteLength < 100) throw new Error(tr("err.answer"));
  return bare ? compress(tidy(fromPcm(sound))) : { blob: new Blob([sound], { type: "audio/mpeg" }), ext: "mp3" };
}

export type Transcription = {
  text: string;
  segments?: { start: number; end: number; text: string }[];
  words?: { start: number; end: number; word: string }[];
};

/** In pieces: a long recording has more bytes than a function takes as arguments. */
async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Speech-to-text. `withSegments` asks for timestamps. */
export async function transcribe(
  model: string,
  audio: Blob,
  filename: string,
  opts: { language?: string; withSegments?: boolean } = {},
): Promise<Transcription> {
  const res = await ask("listen", "audio/transcriptions", {
    model,
    input_audio: { data: await base64(audio), format: filename.split(".").pop() },
    ...(opts.language && { language: opts.language }),
    ...(opts.withSegments && { response_format: "verbose_json", timestamp_granularities: ["segment", "word"] }),
    // Together accepts the request for timestamps and then leaves them out.
    provider: { ignore: ["together"] },
  });
  const data = await res.json();
  return {
    text: (data.text ?? "").trim(),
    segments: Array.isArray(data.segments)
      ? data.segments.map((s: { start: number; end: number; text: string }) => ({
          start: s.start,
          end: s.end,
          text: String(s.text).trim(),
        }))
      : undefined,
    words: Array.isArray(data.words) ? data.words : undefined,
  };
}

/** Public model listings, used for pickers in Settings. */
export async function listModels(kind: "speech" | "transcription" | "image"): Promise<
  { id: string; voices: string[] }[]
> {
  const path = kind === "speech" ? "audio/speech/models" : kind === "transcription" ? "audio/transcriptions/models" : "images/models";
  const res = await fetch(`${BASE}/${path}`);
  if (!res.ok) return [];
  const json = await res.json();
  const list: Array<{ id: string; output_modalities?: Array<{ supported_parameters?: { voice?: { values?: string[] } } }> }> =
    json.data ?? json;
  return list.map((m) => ({
    id: m.id,
    voices: m.output_modalities?.[0]?.supported_parameters?.voice?.values ?? [],
  }));
}

/** What the key has spent, and its limit, in dollars. */
export async function keyStatus(): Promise<{ spent: number; limit: number | null } | null> {
  const key = getApiKey();
  if (!key) return null;
  const res = await fetch(`${BASE}/key`, { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) await fail(res);
  const { data } = await res.json();
  return { spent: data.usage ?? 0, limit: data.limit ?? null };
}
