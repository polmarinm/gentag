/**
 * npm run catalog:voice -- da [--max=0.50] [--short] [--limit=20] [--again]
 * npm run catalog:voice -- da --max=0.10 --sample=<voice>,<voice> [--model=elevenlabs/eleven-v4-turbo]
 *
 * Without --max it only says what is missing and what it would cost. With it, it
 * spends that many dollars at most (see spend.mts).
 *
 * Has every reader record every sentence and card they haven't read yet, in the
 * order they are learned. Sentences are transcribed, to check that they say what
 * they should and to know when each word sounds. Cards and short sentences are
 * compared between voices, to check that they are well pronounced, and what
 * doesn't sound like the others is recorded again. The letters of the lessons
 * that teach to read are recited in rows (see rows.mts).
 *
 * It can be stopped at any moment: run it again and it goes on where it was.
 * --short leaves the sentences of the stories for later. --again gives the
 * doubtful ones another try. --sample reads a few sentences with several voices,
 * to choose, into content/audio/<language>/samples.
 *
 * The OpenRouter key is read from .env.catalog, which git ignores and the app
 * never loads: OPENROUTER_API_KEY=…
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { language, whisperCode } from "../../src/lib/languages";
import { levels, macSays, macVoice, placeOf, samples, shape, type Shape } from "./ear.mts";
import { AUDIO, readTexts } from "./format.mts";
import { isSound, piecesOfRow, soundsLike, SYSTEM } from "./rows.mts";
import { apiKey, Broke, maxOf, openBudget, type Budget } from "./spend.mts";
import {
  audioFile, clipBy, doubtful, forgetUnused, likeness, readerName, READERS, readVoices, saveAudio, timeWords, toSay, writeVoices,
  type Clip, type Reader, type Said, type Voices,
} from "./voices.mts";

const API = "https://openrouter.ai/api/v1";
const CHECKER = "openai/whisper-large-v3";
/** Understands lone words better, at seven times the price: only asked when the first one doubts. */
const SECOND_OPINION = "elevenlabs/scribe-v3";
/** Says how what was heard is read, in the languages where the same sound is written in many ways. */
const READER = "openai/gpt-6-luna";
/** Dollars per character, to say what it will cost before spending it. Google charges by the second. */
const PRICE: Record<string, number> = {
  "google/gemini-3.8-flash-tts": 0.000016, "google/gemini-3.8-flash-lite-tts": 0.000011,
  "microsoft/mai-voice-2.1-flash": 0.000015, "microsoft/mai-voice-2.1": 0.000022,
  "elevenlabs/eleven-flash-v2.5": 0.00004, "elevenlabs/eleven-v4-turbo": 0.00004, "elevenlabs/eleven-v4": 0.00008,
};
const KBPS = 48;
const AT_ONCE = 8;
const TRIES = 3;
/** Google lets a new account make twenty requests a minute to each model. */
const EVERY_MS: Record<string, number> = { google: 3100, openai: 3100 };

const [lang, ...flags] = process.argv.slice(2);
if (!lang || lang.startsWith("-")) throw new Error("Usage: npm run catalog:voice -- <language code>");
const flag = (name: string) => flags.find((f) => f === `--${name}` || f.startsWith(`--${name}=`));
const value = (name: string) => flag(name)?.split("=")[1];

class Fatal extends Broke {}
let budget: Budget | null = null;

/**
 * OpenRouter sets aside the most each request could cost until it ends, which for
 * Google's voices is far more than it does cost. So with little credit only a few fit
 * at once: `room` is how many, and it shrinks when one is refused.
 */
let flying = 0;
let room = AT_ONCE;

async function post(path: string, body: object): Promise<Response> {
  let patience = 10;
  for (let wait = 2000; ; ) {
    while (flying >= room) await new Promise((r) => setTimeout(r, 200));
    flying++;
    const { status, answer, detail } = await request(path, body).finally(() => flying--);
    if (answer) return answer;
    if (status === 402 && /in-flight|weight_exceeds_budget/.test(detail)) {
      // Refused with nothing else going on: there is no more room to wait for.
      patience = flying ? patience - 1 : Math.min(patience - 1, 2);
      room = Math.max(1, Math.min(room, flying));
      if (patience > 0) {
        await new Promise((r) => setTimeout(r, 3000 + Math.random() * 5000));
        continue;
      }
    }
    if ([401, 402, 403].includes(status)) throw new Fatal(`OpenRouter says ${status}: ${detail}`);
    if ((status && status !== 429 && status < 500) || wait > 32_000) throw new Error(`${path} ${status}: ${detail}`);
    await new Promise((r) => setTimeout(r, wait * (0.5 + Math.random() / 2)));
    wait *= 2;
  }
}

/** Status 0 is no answer at all. All of it has arrived when this ends, so what was set aside is free again. */
async function request(path: string, body: object): Promise<{ status: number; answer?: Response; detail: string }> {
  if (!budget) throw new Fatal("This costs money: --max is missing");
  await budget.check();
  try {
    const res = await fetch(`${API}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) return { status: res.status, answer: new Response(await res.arrayBuffer()), detail: "" };
    return { status: res.status, detail: (await res.text()).slice(0, 300) };
  } catch (e) {
    if (e instanceof Broke) throw e;
    return { status: 0, detail: (e as Error).message };
  }
}

/** The voices leave up to a second of silence at the end, which would sound like a pause, and some at the start. */
const TRIM = "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.2,areverse";
/** Google sends bare samples; the others, an mp3. */
const RAW = ["-f", "s16le", "-ar", "24000", "-ac", "1"];

/** Two voices one after the other must sound equally loud. In decibels: what is added, without reaching the ceiling. */
function gain(audio: Buffer): number {
  const x = samples(audio);
  const loud = levels(x);
  const max = Math.max(...loud);
  const voiced = loud.filter((l) => l > max / 10);
  const mean = Math.sqrt(voiced.reduce((n, l) => n + l * l, 0) / voiced.length);
  const peak = x.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
  return Math.min(-18 - 20 * Math.log10(mean), -1.5 - 20 * Math.log10(peak));
}

function ffmpeg(input: Buffer, before: string[], after: string[]): Buffer {
  const r = spawnSync("ffmpeg", ["-v", "error", ...before, "-i", "pipe:0", ...after, "pipe:1"], { input, maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) throw new Fatal(`ffmpeg is needed (brew install ffmpeg). ${r.error?.message ?? r.stderr}`);
  return r.stdout;
}

/** Without that silence, at the same volume and small: this is speech, and it is heard on a phone. */
function compress(audio: Buffer, raw: boolean): Buffer {
  const wav = ffmpeg(audio, raw ? RAW : [], ["-af", TRIM, "-ac", "1", "-ar", "24000", "-f", "wav"]);
  return ffmpeg(wav, [], ["-af", `volume=${gain(wav).toFixed(1)}dB`, "-b:a", `${KBPS}k`, "-write_xing", "0", "-map_metadata", "-1", "-f", "mp3"]);
}

const nextTurn = new Map<string, number>();
/** Waits for this model's next free moment. */
async function turnOf(model: string) {
  const every = EVERY_MS[model.split("/")[0]] ?? 0;
  const at = Math.max(Date.now(), nextTurn.get(model) ?? 0);
  nextTurn.set(model, at + every);
  await new Promise((r) => setTimeout(r, at - Date.now()));
}

/** The letters that a voice would read as something else, and what it is given instead. */
const aloud = new Map<string, string>();

const isGoogle = (reader: Reader) => reader.model.startsWith("google/");
const { english } = language(lang);

// A lone word gives no clue of its language: "man" could be English.
async function speech(input: string, reader: Reader, instructions = `Speak in ${english} (${lang}), clearly, as a native ${english} speaker.`): Promise<Buffer> {
  const google = isGoogle(reader);
  await turnOf(reader.model);
  const res = await post("audio/speech", {
    model: reader.model,
    voice: reader.voice,
    input,
    response_format: google ? "pcm" : "mp3",
    ...(google && { instructions }),
    ...(reader.model.startsWith("elevenlabs/") && { provider: { options: { elevenlabs: { language_code: lang } } } }),
    ...(reader.speed !== 1 && { speed: reader.speed }),
  });
  return Buffer.from(await res.arrayBuffer());
}

function toMp3(audio: Buffer, raw: boolean) {
  const mp3 = compress(audio, raw);
  return { mp3, seconds: Math.round((mp3.length * 8) / KBPS / 10) / 100 };
}

const record = async (text: string, reader: Reader) => toMp3(await speech(aloud.get(text) ?? text, reader), isGoogle(reader));

/** What Whisper makes up when it hears silence, learned from subtitles. */
const INVENTED = /\s*(danske tekster af|undertekster af|subtitles by|subtítulos)\b.*$/i;

async function listen(mp3: Buffer, model = CHECKER) {
  const res = await post("audio/transcriptions", {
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

const sounds = new Map<string, Promise<string>>();
let waiting: { heard: string; tell: (sound: string) => void; fail: (e: unknown) => void }[] = [];
/** How what was heard sounds: 4 is し, and 火 and 日 are both ひ. */
function soundOf(heard: string): Promise<string> {
  if (!heard || isSound(heard, lang)) return Promise.resolve(heard);
  if (!sounds.has(heard))
    sounds.set(heard, new Promise((tell, fail) => {
      // All the ones that come up while waiting for a turn go together.
      if (waiting.push({ heard, tell, fail }) === 1) void turnOf(READER).then(askSounds);
    }));
  return sounds.get(heard)!;
}

async function askSounds() {
  const asked = waiting;
  waiting = [];
  try {
    const res = await post("chat/completions", {
      model: READER,
      messages: [
        { role: "system", content: `Each line is something heard in ${english}, however it was written down. "sounds": how each one is read aloud, in ${SYSTEM[lang] ?? "a simple romanization"}: digits, characters and Latin letters too, and nothing else. The lines have nothing to do with each other. Exactly one entry per line, same order.` },
        { role: "user", content: JSON.stringify(asked.map((x) => x.heard)) },
      ],
      response_format: { type: "json_schema", json_schema: { name: "sounds", strict: true, schema: { type: "object", properties: { sounds: { type: "array", items: { type: "string" } } }, required: ["sounds"], additionalProperties: false } } },
    });
    const found = JSON.parse((await res.json()).choices[0].message.content).sounds as string[];
    if (found.length !== asked.length) throw new Error(`${asked.length} sounds asked for, ${found.length} given`);
    asked.forEach((x, i) => x.tell(found[i].trim()));
  } catch (e) {
    for (const x of asked) {
      sounds.delete(x.heard);
      x.fail(e);
    }
  }
}

/** What two listeners understand of something short, and whether it sounds as it should. */
async function byEar(x: Said, mp3: Buffer) {
  const both = await Promise.all([CHECKER, SECOND_OPINION].map(async (model) => {
    const { heard } = await listen(mp3, model);
    return { heard, score: soundsLike(x.sound!, await soundOf(heard), lang) };
  }));
  const [a, b] = both.sort((p, q) => q.score - p.score);
  return { heard: a.heard, score: a.score, sure: a.score + b.score };
}

/** The letters of a lesson in one go, until each of them is well understood. */
async function recite(row: Said[], reader: Reader): Promise<Map<string, Clip>> {
  const best = new Map<string, { clip: Clip; sure: number }>();
  const stop = language(lang).noSpaces ? "。" : ".";
  for (let n = 0; n < TRIES + 1 && !row.every((x) => (best.get(x.text)?.sure ?? 0) >= 2); n++) {
    const audio = await speech(
      row.map((x) => (aloud.get(x.text) ?? x.text) + stop).join("\n"),
      reader,
      `You are a ${english} teacher reading a chart of letters aloud to a beginner. Say each one on its own, slowly and clearly, in a calm, flat, neutral tone, with a full second of silence after each. They are the sounds of letters, not words or exclamations.`,
    );
    const pcm = ffmpeg(audio, isGoogle(reader) ? RAW : [], RAW);
    const pieces = piecesOfRow(levels(samples(ffmpeg(pcm, RAW, ["-f", "wav"]))));
    if (pieces.length !== row.length) continue;
    await Promise.all(row.map(async (x, i) => {
      // Hundredths of a second, at 24000 samples of two bytes.
      const { mp3, seconds } = toMp3(pcm.subarray(pieces[i][0] * 480, pieces[i][1] * 480), true);
      const { sure, ...found } = await byEar(x, mp3);
      if (sure <= (best.get(x.text)?.sure ?? -1)) return;
      best.set(x.text, { sure, clip: { file: saveAudio(lang, mp3), by: readerName(reader), seconds, ...found } });
    }));
  }
  return new Map([...best].map(([text, { clip }]) => [text, clip]));
}

/** Records it and, if it is a sentence, checks what is understood, up to three times. Keeps the best. */
async function say(x: Said, reader: Reader): Promise<Clip> {
  const { text, card, sound } = x;
  let best: Clip | null = null;
  for (let i = 0; i < (card && !sound ? 1 : TRIES) && (!best || doubtful(text, best)); i++) {
    const { mp3, seconds } = await record(i === 0 ? text : asSentence(text), reader);
    // A card is judged by its sound, when all the voices have read it.
    const found = sound ? await byEar(x, mp3).then(({ heard, score }) => ({ heard, score })) : card ? {} : await check(text, mp3, seconds, card);
    if (best && (found.score ?? 0) <= (best.score ?? 0)) continue;
    best = { file: saveAudio(lang, mp3), by: readerName(reader), seconds, ...found };
  }
  return best!;
}

/** Longer than this, what is understood says more than how it sounds. */
const SHORT = 40;
const CONTRASTS = 30;
const mac = macVoice(lang);
const shapes = new Map<string, Shape>();
function shapeOf(file: string): Shape {
  const known = shapes.get(file);
  if (known) return known;
  const s = shape(samples(file));
  shapes.set(file, s);
  return s;
}

/** Compares a clip with the other voices: the same text among the thirty most alike in length. */
function place(text: string, clip: Shape, reader: Reader, voices: Voices, shared: string[]): number {
  const others = voices.readers.filter((r) => r !== reader);
  const near = shared
    .filter((t) => t !== text)
    .sort((a, b) => Math.abs(a.length - text.length) - Math.abs(b.length - text.length) || (a < b ? -1 : 1))
    .slice(0, CONTRASTS);
  const all = [text, ...near];
  return placeOf(clip, [
    ...others.map((r) => all.map((t) => shapeOf(audioFile(lang, clipBy(voices, t, r)!.file)))),
    ...(mac ? [all.map((t) => shapeOf(macSays(lang, mac, aloud.get(t) ?? t)))] : []),
  ]);
}

/** Judges by its sound everything short that all the voices have read, and records again what fails. */
async function compare(voices: Voices, said: Said[], retake: boolean) {
  const shared = said.filter((x) => !x.sound).map((x) => x.text).filter((t) => t.length <= SHORT && voices.readers.every((r) => clipBy(voices, t, r)));
  if (shared.length <= CONTRASTS || (voices.readers.length < 2 && !mac)) return;
  const judge = () => {
    for (const t of shared)
      for (const r of voices.readers) {
        const clip = clipBy(voices, t, r)!;
        clip.place = place(t, shapeOf(audioFile(lang, clip.file)), r, voices, shared);
      }
  };
  judge();
  if (!retake) return;
  const cards = new Map(said.map((x) => [x.text, x.card]));
  const wrong = voices.readers.map((r) => shared.filter((t) => doubtful(t, clipBy(voices, t, r)!)));
  console.log(`Unlike the other voices: ${voices.readers.map((r, i) => `${r.voice} ${wrong[i].length}`).join(", ")}, of ${shared.length}`);
  await Promise.all(voices.readers.map((reader, i) => inParallel(wrong[i], async (text) => {
    const clip = clipBy(voices, text, reader)!;
    for (let n = 0; n < TRIES && doubtful(text, clip); n++) {
      const { mp3, seconds } = await record(n % 2 ? text : asSentence(text), reader);
      const at = place(text, shape(samples(mp3)), reader, voices, shared);
      if (at >= clip.place!) continue;
      const found = cards.get(text) ? {} : await check(text, mp3, seconds, false);
      if (found.score !== undefined && found.score < (clip.score ?? 0) - 0.1) continue;
      Object.assign(clip, { file: saveAudio(lang, mp3), seconds, place: at, ...found });
    }
  }, 3)));
  judge();
}

async function inParallel<T>(list: T[], work: (x: T) => Promise<void>, atOnce = AT_ONCE) {
  const queue = [...list];
  let fatal: unknown = null;
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let x = queue.shift(); x !== undefined && !fatal; x = queue.shift())
        await work(x).catch((e) => {
          if (e instanceof Broke) fatal = e;
          else console.log(`  ✗ ${e.message}`);
        });
    }),
  );
  if (fatal) throw fatal;
}

const texts = readTexts(lang);
for (const { text, say } of toSay(texts, lang)) if (say) aloud.set(text, say);
const saved = readVoices(lang);
const readers = saved?.readers.length ? saved.readers : READERS;

async function sample(names: string[]) {
  const dir = join(AUDIO, lang, "samples");
  mkdirSync(dir, { recursive: true });
  // One phrase from every few texts of the path: greetings, questions and stories.
  const all = texts.map((t) => t.sentences[1].text);
  const phrases = [0, 3, 6, 9, 15, 20, 30, 40].flatMap((i) => all[i] ?? []);
  await inParallel(names, async (voice) => {
    const r = { ...readers[0], model: value("model") ?? readers[0].model, voice };
    const { mp3, seconds } = await record(phrases.join(" "), r);
    const file = join(dir, `${r.model.split("/")[1]}-${voice.replace(/:.*/, "")}.mp3`);
    writeFileSync(file, mp3);
    console.log(`${likeness(phrases.join(" "), (await listen(mp3)).heard, lang)}  ${seconds}s  ${file}`);
  });
}

async function all() {
  const voices: Voices = { readers, clips: saved?.clips ?? {} };
  const wanted = toSay(texts, lang);
  const said = wanted.filter((x) => !flag("short") || x.card || x.phrase);
  const pending = readers.map((reader) => {
    const have = (text: string) => {
      const clip = clipBy(voices, text, reader);
      // The short ones get their second chance when they are compared.
      const redo = flag("again") && clip && (text.length > SHORT || !!said.find((x) => x.text === text)?.sound) && doubtful(text, clip);
      return !!clip && !redo && existsSync(audioFile(lang, clip.file));
    };
    return { reader, list: said.filter((x) => !have(x.text)).slice(0, Number(value("limit") ?? Infinity)) };
  });
  for (const { reader, list } of pending) {
    const chars = list.reduce((n, x) => n + x.text.length, 0);
    console.log(`${readerName(reader)}: ${list.length} clips, ${chars} characters, about $${(chars * (PRICE[reader.model] ?? 0.0001) * 1.1).toFixed(2)}`);
  }
  let done = 0;
  const total = pending.reduce((n, p) => n + p.list.length, 0);
  // With nothing to record it only listens again to what there is, on this computer.
  if (flag("estimate") || ((total > 0 || flag("again")) && maxOf(flags) === null)) {
    console.log("Checks and second takes can add half as much again. To record: --max=<dollars it may spend>");
    return;
  }
  if (total > 0 || flag("again")) budget = await openBudget(`voice ${lang}`, maxOf(flags));
  const save = () => writeVoices(lang, voices);
  process.on("SIGINT", () => {
    save();
    process.exit(130);
  });
  try {
    const keep = (text: string, clip: Clip) => {
      voices.clips[text] = [...(voices.clips[text] ?? []).filter((c) => c.by !== clip.by), clip];
      if (++done % 50) return;
      save();
      console.log(`  ${done}/${total}`);
    };
    await Promise.all(pending.map(async ({ reader, list }) => {
      // First whole rows of letters; whatever doesn't come out of them goes alone, like the rest.
      const recited = new Set<string>();
      await inParallel([...new Set(list.flatMap((x) => x.row ?? []))], async (row) => {
        const clips = await recite(said.filter((x) => x.row === row), reader);
        for (const { text } of list) if (clips.has(text) && !recited.has(text)) {
          recited.add(text);
          keep(text, clips.get(text)!);
        }
      }, 2);
      await inParallel(list.filter((x) => !recited.has(x.text)), async (x) => keep(x.text, await say(x, reader)), AT_ONCE / 2);
    }));
    save();
    await compare(voices, said, total > 0 || !!flag("again"));
  } finally {
    save();
  }
  // Former readers stand in for the current ones until those have read everything.
  const names = readers.map(readerName);
  if (wanted.every((x) => readers.every((r) => clipBy(voices, x.text, r)))) {
    for (const [text, list] of Object.entries(voices.clips)) voices.clips[text] = list.filter((c) => names.includes(c.by));
    save();
  }
  forgetUnused(lang, voices);
  report(voices, wanted);
}

function report(voices: Voices, wanted: Said[]) {
  for (const reader of readers) {
    const clips = wanted.flatMap(({ text, card }) => {
      const clip = clipBy(voices, text, reader);
      return clip ? [{ text, card, clip }] : [];
    });
    const minutes = clips.reduce((n, c) => n + c.clip.seconds, 0) / 60;
    const silent = clips.filter((c) => !c.card && !c.clip.words).length;
    const doubts = clips.filter((c) => doubtful(c.text, c.clip)).sort((a, b) => (b.clip.place ?? 0) - (a.clip.place ?? 0) || (a.clip.score ?? 0) - (b.clip.score ?? 0));
    console.log(`${reader.voice}: ${clips.length}/${wanted.length} recorded, ${minutes.toFixed(0)} min. ${silent} sentences without word timings. ${doubts.length} to listen to:`);
    for (const { text, clip } of doubts.slice(0, 40)) console.log(`  #${clip.place ?? "–"} ${clip.score ?? ""}  ${text}  ${clip.heard ? `→  ${clip.heard}  ` : ""}(${clip.file})`);
  }
}

try {
  const names = value("sample");
  if (names) {
    budget = await openBudget(`voice samples ${lang}`, maxOf(flags));
    await sample(names.split(","));
  } else await all();
} catch (e) {
  if (!(e instanceof Broke)) throw e;
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await budget?.close();
}
