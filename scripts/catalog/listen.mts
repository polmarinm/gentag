/**
 * Which model understands a language best, tried with a recording of real people.
 *
 * npm run catalog:listen -- da <recording> <reference.txt> [--max=1.00] [--only=scribe,gemini] [--show]
 *
 * The reference says what is really said, clip by clip:
 *
 *   ## 0-36.3
 *   Jeg er {42|toogfyrre} år gammel. {Øh|} jeg kan ikke lide …
 *
 * {a|b} takes either, {a|} may be missing and {*} is what nobody can make out:
 * a few words there don't count, whatever they are. Every answer is kept, so changing the
 * reference and counting again is free: only what is missing is paid for.
 * Besides OpenRouter it asks syv.ai, if there is a SYV_API_KEY in .env.local.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE, ROOT } from "./format.mts";
import { apiKey, maxOf, openBudget } from "./spend.mts";

const OPENROUTER = "https://openrouter.ai/api/v1";
const SYV = "https://platform.syv.ai/v1";
const AT_ONCE = 6;

/** Chat models that also listen. They are asked for the times, like the app would. */
const CHAT = [
  "google/gemini-4-carbon", "google/gemini-4-argon", "google/gemini-4-neon", "google/gemini-4-hydrogen", "google/gemini-helium",
  "google/gemini-3.8-flash", "google/gemini-3.5-flash-lite", "openai/gpt-6.3-astra", "openai/gpt-audio", "meta/muse-wonder",
  "meta/muse-ember-1.1", "qwen/qwen3.8-omni-flash", "xiaomi/mimo-v2.6-pro",
];
const SYVS = ["syv-transcribe", "syvai/hviske-v6", "syvai/hviske-v5.3"];

export type Clip = { from: number; to: number; words: string[][][] };
type Heard = { text: string; lines: number; words: number };

const tidy = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean)
    // Hesitation is written by some and left out by others.
    .filter((w) => !/^(øh+m?|h+m+|mm+|eh+|åh+|ah+)$/.test(w));

const ANYTHING = "*";
const A_FEW = 8;
/** Each place of a clip, with everything that would be right there. */
export function readReference(text: string): Clip[] {
  return text.split(/^## /m).slice(1).map((block) => {
    const [head, ...rest] = block.split("\n");
    const [from, to] = head.split("-").map(Number);
    const words = rest.join(" ").split(/(\{[^}]*\})/).flatMap((part) =>
      part.startsWith("{") ? [part.slice(1, -1).split("|").map((o) => (o === "*" ? [ANYTHING] : tidy(o)))] : tidy(part).map((w) => [[w]]));
    return { from, to, words };
  });
}

/** Words added, missing or changed, choosing at each place what is closest to what was heard. */
export function mistakes(words: string[][][], heard: string): number {
  const said = tidy(heard);
  let row = said.map((_, i) => i).concat(said.length);
  for (const options of words) {
    const ends = options.map((option) => {
      let now = row;
      if (option[0] === ANYTHING) return now.map((_, i) => Math.min(...now.slice(Math.max(0, i - A_FEW), i + 1)));
      for (const w of option) {
        const next = [now[0] + 1];
        for (let i = 0; i < said.length; i++) next.push(Math.min(now[i + 1] + 1, next[i] + 1, now[i] + (said[i] === w ? 0 : 1)));
        now = next;
      }
      return now;
    });
    row = row.map((_, i) => Math.min(...ends.map((e) => e[i])));
  }
  return row[said.length];
}
export const lengthOf = (c: Clip) => c.words.reduce((n, options) => n + (options[0][0] === ANYTHING ? 0 : options[0].length), 0);

async function answer(res: Response) {
  const body = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${body.slice(0, 160)}`);
  return JSON.parse(body);
}

async function ask(model: string, wav: Buffer, lang: string): Promise<unknown> {
  const signal = AbortSignal.timeout(180_000);
  if (SYVS.includes(model)) {
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "clip.wav");
    form.set("model", model);
    form.set("language", lang);
    form.set("response_format", "verbose_json");
    return answer(await fetch(`${SYV}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${process.env.SYV_API_KEY}` }, body: form, signal }));
  }
  const headers = { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" };
  const sound = { data: wav.toString("base64"), format: "wav" };
  const name = new Intl.DisplayNames("en", { type: "language" }).of(lang);
  if (CHAT.includes(model))
    return answer(await fetch(`${OPENROUTER}/chat/completions`, {
      method: "POST", headers, signal,
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: [
          { type: "text", text: `Transcribe this ${name} recording word for word, exactly as it is said, in ${name}. Several people may be talking. Don't translate, correct, soften or leave anything out. One line per sentence, each as: start in seconds | end in seconds | text. Nothing else.` },
          { type: "input_audio", input_audio: sound },
        ] }],
      }),
    }));
  const body = (extra: object) => JSON.stringify({ model, input_audio: sound, language: lang, provider: { ignore: ["together"] }, ...extra });
  const send = async (extra: object) => answer(await fetch(`${OPENROUTER}/audio/transcriptions`, { method: "POST", headers, signal, body: body(extra) }));
  // Not all of them know how to give the times.
  return send({ response_format: "verbose_json", timestamp_granularities: ["segment", "word"] }).catch((e: Error) => {
    if (!/^4(00|04|22)/.test(e.message)) throw e;
    return send({});
  });
}

/** OpenRouter sets money aside for each request on its way: with little left, some have to wait their turn. */
async function patiently<T>(job: () => Promise<T>, tries = 12): Promise<T> {
  for (let i = 1; ; i++)
    try {
      return await job();
    } catch (e) {
      if (i >= tries || !/^(402.*in-flight|429|5\d\d)/.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, 1000 + 500 * i * Math.random()));
    }
}

function read(raw: { text?: string; segments?: unknown[]; words?: unknown[]; choices?: { message: { content: string } }[] }): Heard {
  if (!raw.choices) return { text: raw.text ?? "", lines: raw.segments?.length ?? 0, words: raw.words?.length ?? 0 };
  const lines = (raw.choices[0].message.content ?? "").split("\n").map((l) => l.split("|")).filter((l) => l.length >= 3);
  return { text: lines.length ? lines.map((l) => l.slice(2).join(" ")).join(" ") : (raw.choices[0].message.content ?? ""), lines: lines.length, words: 0 };
}

if (process.argv[1] === import.meta.filename) {
  const [lang, recording, reference] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
  const only = flags.find((f) => f.startsWith("--only="))?.slice(7).split(",");
  const clips = readReference(readFileSync(reference, "utf8"));
  const max = maxOf(flags);
  if (existsSync(join(ROOT, ".env.local"))) process.loadEnvFile(join(ROOT, ".env.local"));

  const listed: { id: string }[] = (await (await fetch(`${OPENROUTER}/models?output_modalities=transcription`)).json()).data;
  const models = [...listed.map((m) => m.id).filter((id) => !/:batch|:free|medical/.test(id)), ...CHAT, ...(process.env.SYV_API_KEY ? SYVS : [])]
    .filter((id) => !only || only.some((o) => id.includes(o)));

  const dir = join(CACHE, "listen", createHash("sha1").update(readFileSync(recording)).digest("hex").slice(0, 12));
  const fileOf = (model: string, c: Clip) => join(dir, model.replaceAll("/", "__"), `${c.from}-${c.to}.json`);
  const missing = models.flatMap((model) => clips.filter((c) => !existsSync(fileOf(model, c))).map((clip) => ({ model, clip })));
  const failed = new Map<string, string>();

  if (missing.length && max === null) console.log(`${missing.length} answers missing. To ask for them: --max=<dollars it may spend>`);
  else if (missing.length) {
    const budget = await openBudget(`listen ${lang}`, max);
    const cut = new Map(clips.map((c) => [c, spawnSync("ffmpeg", ["-v", "error", "-ss", String(c.from), "-to", String(c.to), "-i", recording, "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"], { maxBuffer: 1 << 28 }).stdout]));
    let next = 0;
    try {
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        while (next < missing.length) {
          const { model, clip } = missing[next++];
          if (failed.has(model)) continue;
          await budget.check();
          try {
            const raw = await patiently(() => ask(model, cut.get(clip)!, lang));
            mkdirSync(join(fileOf(model, clip), ".."), { recursive: true });
            writeFileSync(fileOf(model, clip), JSON.stringify(raw));
          } catch (e) {
            failed.set(model, (e as Error).message);
          }
        }
      }));
    } finally {
      await budget.close();
    }
  }

  const total = clips.reduce((n, c) => n + lengthOf(c), 0);
  const rows = models.flatMap((model) => {
    if (!clips.every((c) => existsSync(fileOf(model, c)))) return [];
    const heard = clips.map((c) => read(JSON.parse(readFileSync(fileOf(model, c), "utf8"))));
    const wrong = clips.map((c, i) => mistakes(c.words, heard[i].text));
    return [{ model, heard, wrong, all: wrong.reduce((a, b) => a + b, 0) }];
  }).sort((a, b) => a.all - b.all);
  if (total) console.log(`wrong  times  ${clips.map((c) => String(c.from).padStart(5)).join(" ")}  model`);
  for (const { model, heard, wrong, all } of rows) {
    const times = heard.every((h) => h.words) ? "word" : heard.every((h) => h.lines) ? "line" : "–";
    if (total) console.log(`${((100 * all) / total).toFixed(1).padStart(4)}%  ${times.padEnd(5)} ${wrong.map((w, i) => `${Math.round((100 * w) / Math.max(1, lengthOf(clips[i])))}`.padStart(5)).join(" ")}  ${model}`);
    if (flags.includes("--show")) heard.forEach((h, i) => console.log(`   [${clips[i].from}] ${h.text}`));
  }
  for (const [model, why] of failed) console.log(`No answer from ${model}: ${why}`);
}
