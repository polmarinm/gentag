/**
 * Minimal OpenRouter client. Runs in the browser with the user's own key,
 * which is kept in localStorage and never sent to our server.
 */

const BASE = "https://openrouter.ai/api/v1";
const KEY_STORAGE = "gentag.openrouterKey";

export function getApiKey(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(KEY_STORAGE);
  } catch {
    return null;
  }
}

export function setApiKey(key: string | null) {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key.trim());
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    /* storage unavailable */
  }
}

function headers(): HeadersInit {
  const key = getApiKey();
  if (!key) throw new Error("No OpenRouter API key set. Add it in Settings.");
  return { Authorization: `Bearer ${key}`, "X-Title": "Gentag", "Content-Type": "application/json" };
}

async function fail(res: Response): Promise<never> {
  if (res.status === 401) throw new Error("OpenRouter rejected your API key. Check it in Settings.");
  if (res.status === 402) throw new Error("Your OpenRouter account is out of credits.");
  let msg = `${res.status} ${res.statusText}`;
  try {
    const body = await res.json();
    msg = body?.error?.message ?? JSON.stringify(body);
  } catch {
    /* not JSON */
  }
  throw new Error(`OpenRouter: ${msg}`);
}

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
};

export async function chat(model: string, messages: ChatMessage[], opts: { temperature?: number } = {}) {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ model, messages, temperature: opts.temperature ?? 0.4 }),
  });
  if (!res.ok) await fail(res);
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
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      response_format: { type: "json_schema", json_schema: { name: schemaName, strict: true, schema } },
    }),
  });
  if (!res.ok) await fail(res);
  const data = await res.json();
  const content: string = data.choices?.[0]?.message?.content ?? "";
  // Some models wrap JSON in code fences despite the schema; strip them.
  const cleaned = content.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error("The model did not return valid JSON. Try again or pick another chat model.");
  }
}

/** Generates one image and returns it as a Blob. */
export async function generateImage(model: string, prompt: string): Promise<Blob> {
  const res = await fetch(`${BASE}/images`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ model, prompt, aspect_ratio: "1:1", n: 1 }),
  });
  if (!res.ok) await fail(res);
  const data = await res.json();
  const img = data.data?.[0];
  if (!img) throw new Error("No image returned");
  if (img.b64_json) {
    const bytes = Uint8Array.from(atob(img.b64_json), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: img.media_type ?? "image/png" });
  }
  if (img.url) {
    const r = await fetch(img.url);
    return await r.blob();
  }
  throw new Error("Unexpected image response");
}

/** Text-to-speech, returned as an MP3 blob. */
export async function textToSpeech(model: string, voice: string, input: string): Promise<Blob> {
  const res = await fetch(`${BASE}/audio/speech`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ model, input, voice: voice || undefined, response_format: "mp3" }),
  });
  if (!res.ok) await fail(res);
  const type = res.headers.get("content-type") ?? "audio/mpeg";
  if (type.includes("json")) {
    const data = await res.json();
    if (data.url) return await (await fetch(data.url)).blob();
    if (data.audio) {
      const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
      return new Blob([bytes], { type: data.media_type ?? "audio/mpeg" });
    }
    throw new Error("Unexpected speech response");
  }
  return new Blob([await res.arrayBuffer()], { type: "audio/mpeg" });
}

export type Transcription = {
  text: string;
  segments?: { start: number; end: number; text: string }[];
};

/** In pieces: a long recording has more bytes than a function takes as arguments. */
async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Speech-to-text. `withSegments` asks for timestamps (Whisper's verbose_json). */
export async function transcribe(
  model: string,
  audio: Blob,
  filename: string,
  opts: { language?: string; withSegments?: boolean } = {},
): Promise<Transcription> {
  const res = await fetch(`${BASE}/audio/transcriptions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model,
      input_audio: { data: await base64(audio), format: filename.split(".").pop() },
      ...(opts.language && { language: opts.language }),
      ...(opts.withSegments && { response_format: "verbose_json", timestamp_granularities: ["segment"] }),
      // Together accepts the request for timestamps and then leaves them out.
      provider: { ignore: ["together"] },
    }),
  });
  if (!res.ok) await fail(res);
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
