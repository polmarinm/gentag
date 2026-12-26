/**
 * npm run catalog:voice -- da [--estimate] [--limit=20] [--again]
 * npm run catalog:voice -- da --sample=<voice>,<voice> [--model=elevenlabs/eleven-v4-turbo]
 *
 * Records every sentence and card that has no voice yet, transcribes each clip
 * to check that it says what it should, and records the doubtful ones again.
 * It can be stopped at any moment: run it again and it goes on where it was.
 * --again gives the doubtful ones another try. --sample reads a few sentences
 * with several voices, to choose one, into content/audio/<language>/samples.
 *
 * The OpenRouter key is read from .env.catalog, which git ignores and the app
 * never loads: OPENROUTER_API_KEY=…
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defaultVoice } from "../../src/lib/settings";
import { whisperCode } from "../../src/lib/languages";
import { AUDIO, ROOT, readTexts } from "./format.mts";
import {
  audioFile, clipOf, doubtful, forgetUnused, likeness, readerName, readVoices, saveAudio, timeWords, toSay, writeVoices,
  type Clip, type Reader, type Voices,
} from "./voices.mts";

const API = "https://openrouter.ai/api/v1/audio";
const CHECKER = "openai/whisper-large-v3";
/** Understands lone words better, at seven times the price: only asked when the first one doubts. */
const SECOND_OPINION = "elevenlabs/scribe-v3";
/** Dollars per character, to say what it will cost before spending it. */
const PRICE: Record<string, number> = {
  "microsoft/mai-voice-2.1-flash": 0.000015, "microsoft/mai-voice-2.1": 0.000022,
  "elevenlabs/eleven-flash-v2.5": 0.00004, "elevenlabs/eleven-v4-turbo": 0.00004, "elevenlabs/eleven-v4": 0.00008,
};
const KBPS = 64;
const AT_ONCE = 8;
const TRIES = 3;

const [lang, ...flags] = process.argv.slice(2);
if (!lang || lang.startsWith("-")) throw new Error("Usage: npm run catalog:voice -- <language code>");
const flag = (name: string) => flags.find((f) => f === `--${name}` || f.startsWith(`--${name}=`));
const value = (name: string) => flag(name)?.split("=")[1];

class Fatal extends Error {}

function key(): string {
  const file = join(ROOT, ".env.catalog");
  if (existsSync(file)) process.loadEnvFile(file);
  const k = process.env.OPENROUTER_API_KEY?.trim();
  if (!k) throw new Fatal("No key. Write it in .env.catalog, after OPENROUTER_API_KEY=");
  return k;
}

async function post(path: string, body: object) {
  for (let wait = 1000; ; wait *= 2) {
    const res = await fetch(`${API}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    }).catch((e: Error) => e);
    if (!(res instanceof Error) && res.ok) return res;
    const status = res instanceof Error ? 0 : res.status;
    const detail = res instanceof Error ? res.message : (await res.text()).slice(0, 300);
    // Each call sets some balance aside until it ends: with little left, they take turns.
    const waiting = status === 402 && detail.includes("in-flight");
    if ([401, 402, 403].includes(status) && !(waiting && wait <= 16_000)) throw new Fatal(`OpenRouter says ${status}: ${detail}`);
    if ((status && !waiting && status !== 429 && status < 500) || wait > 16_000) throw new Error(`${path} ${status}: ${detail}`);
    await new Promise((r) => setTimeout(r, wait * (0.5 + Math.random() / 2)));
  }
}

/** The voices leave up to a second of silence at the end, which would sound like a pause. */
const TRIM = "areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.2,areverse";

/** Without that silence and in half the size: this is speech, and it is heard on a phone. */
function compress(mp3: Buffer): Buffer {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", "pipe:0", "-af", TRIM, "-ac", "1", "-b:a", `${KBPS}k`, "-write_xing", "0", "-map_metadata", "-1", "-f", "mp3", "pipe:1"], {
    input: mp3, maxBuffer: 1 << 26,
  });
  if (r.error || r.status !== 0) throw new Fatal(`ffmpeg is needed (brew install ffmpeg). ${r.error?.message ?? r.stderr}`);
  return r.stdout;
}

async function record(text: string, reader: Reader) {
  const res = await post("speech", {
    model: reader.model,
    voice: reader.voice,
    input: text,
    response_format: "mp3",
    // A lone word gives no clue of its language: "man" could be English.
    ...(reader.model.startsWith("elevenlabs/") && { provider: { options: { elevenlabs: { language_code: lang } } } }),
    ...(reader.speed !== 1 && { speed: reader.speed }),
  });
  const mp3 = compress(Buffer.from(await res.arrayBuffer()));
  return { mp3, seconds: Math.round((mp3.length * 8) / KBPS / 10) / 100 };
}

/** What Whisper makes up when it hears silence, learned from subtitles. */
const INVENTED = /\s*(danske tekster af|undertekster af|subtitles by|subtítulos)\b.*$/i;

async function listen(mp3: Buffer, model = CHECKER) {
  const res = await post("transcriptions", {
    model, input_audio: { data: mp3.toString("base64"), format: "mp3" }, language: whisperCode(lang),
    response_format: "verbose_json", timestamp_granularities: ["word"],
    // Together accepts the request for timestamps and then leaves them out.
    ...(model === CHECKER && { provider: { order: ["groq", "deepinfra"], ignore: ["together"] } }),
  });
  const data = await res.json();
  return { heard: (data.text ?? "").trim().replace(INVENTED, "") as string, timed: (data.words ?? []) as { word: string; start: number; end: number }[] };
}

/** A card on its own is a fragment; written as a sentence, some voices say it better. */
const asSentence = (text: string) => text.charAt(0).toLocaleUpperCase(lang) + text.slice(1) + (/[.!?…]$/.test(text) ? "" : ".");

/** What is heard in a clip, by whoever understands it better. */
async function check(text: string, mp3: Buffer, seconds: number, card: boolean) {
  let best: Pick<Clip, "heard" | "score" | "words"> = {};
  for (const model of [CHECKER, SECOND_OPINION]) {
    const { heard, timed } = await listen(mp3, model);
    const score = likeness(text, heard, lang);
    const words = card ? undefined : timeWords(text, timed.map((w) => ({ ...w, end: Math.min(w.end, seconds) })), lang);
    if (best.score === undefined || score > best.score) best = { ...(words && { words }), heard, score };
    if (!doubtful(text, { ...best, seconds })) break;
  }
  return best;
}

/** Records and checks, up to three times, and keeps the best. */
async function say(text: string, card: boolean, reader: Reader, first: Clip | null): Promise<Clip> {
  let best = first && { ...first, ...(await check(text, readFileSync(audioFile(lang, first.file)), first.seconds, card)) };
  for (let i = 0; i < TRIES && (!best || doubtful(text, best)); i++) {
    const { mp3, seconds } = await record(i === 0 ? text : asSentence(text), reader);
    const found = await check(text, mp3, seconds, card);
    if (best && (found.score ?? 0) <= (best.score ?? 0)) continue;
    best = { file: saveAudio(lang, mp3), by: readerName(reader), seconds, ...found };
  }
  return best!;
}

async function inParallel<T>(list: T[], work: (x: T) => Promise<void>) {
  const queue = [...list];
  let fatal: unknown = null;
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let x = queue.shift(); x !== undefined && !fatal; x = queue.shift())
        await work(x).catch((e) => {
          if (e instanceof Fatal) fatal = e;
          else console.log(`  ✗ ${e.message}`);
        });
    }),
  );
  if (fatal) throw fatal;
}

const texts = readTexts(lang);
const saved = readVoices(lang);
const reader: Reader = {
  model: value("model") ?? saved?.model ?? defaultVoice(lang).tts,
  voice: value("voice") ?? saved?.voice ?? defaultVoice(lang).ttsVoice,
  speed: Number(value("speed") ?? saved?.speed ?? 1),
};

async function sample(names: string[]) {
  const dir = join(AUDIO, lang, "samples");
  mkdirSync(dir, { recursive: true });
  // One phrase from every few texts of the path: greetings, questions and stories.
  const all = texts.map((t) => t.sentences[1].text);
  const phrases = [0, 3, 6, 9, 15, 20, 30, 40].flatMap((i) => all[i] ?? []);
  await inParallel(names, async (voice) => {
    const r = { ...reader, voice };
    const { mp3, seconds } = await record(phrases.join(" "), r);
    const file = join(dir, `${r.model.split("/")[1]}-${voice.replace(/:.*/, "")}.mp3`);
    writeFileSync(file, mp3);
    console.log(`${likeness(phrases.join(" "), (await listen(mp3)).heard, lang)}  ${seconds}s  ${file}`);
  });
}

async function all() {
  const voices: Voices = { ...reader, clips: saved?.clips ?? {} };
  const pending = toSay(texts)
    .map((x) => ({ ...x, clip: clipOf(voices, x.text) }))
    .filter(({ text, clip }) => !clip || !existsSync(audioFile(lang, clip.file)) || (flag("again") && doubtful(text, clip)))
    .slice(0, Number(value("limit") ?? Infinity));
  const chars = pending.reduce((n, x) => n + x.text.length, 0);
  console.log(`${readerName(reader)}: ${pending.length} clips, ${chars} characters, about $${(chars * (PRICE[reader.model] ?? 0.0001) * 1.1).toFixed(2)}`);
  if (flag("estimate") || !pending.length) return report(voices);
  let done = 0;
  const save = () => writeVoices(lang, voices);
  process.on("SIGINT", () => {
    save();
    process.exit(130);
  });
  try {
    await inParallel(pending, async ({ text, card, clip }) => {
      voices.clips[text] = await say(text, card, reader, clip && existsSync(audioFile(lang, clip.file)) ? clip : null);
      if (++done % 50) return;
      save();
      console.log(`  ${done}/${pending.length}`);
    });
  } finally {
    save();
  }
  forgetUnused(lang, voices);
  report(voices);
}

function report(voices: Voices) {
  const wanted = toSay(texts);
  const clips = wanted.flatMap(({ text, card }) => {
    const clip = clipOf(voices, text);
    return clip ? [{ text, card, clip }] : [];
  });
  const minutes = clips.reduce((n, c) => n + c.clip.seconds, 0) / 60;
  const silent = clips.filter((c) => !c.card && !c.clip.words).length;
  const doubts = clips.filter((c) => doubtful(c.text, c.clip)).sort((a, b) => (a.clip.score ?? 0) - (b.clip.score ?? 0));
  console.log(`${clips.length}/${wanted.length} recorded, ${minutes.toFixed(0)} min. ${silent} sentences without word timings. ${doubts.length} to listen to:`);
  for (const { text, clip } of doubts.slice(0, 60)) console.log(`  ${clip.score}  ${text}  →  ${clip.heard}  (${clip.file})`);
}

try {
  const names = value("sample");
  if (names) await sample(names.split(","));
  else await all();
} catch (e) {
  if (!(e instanceof Fatal)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
