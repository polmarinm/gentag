/**
 * The voices of a language: the mp3 files in content/audio/<language>/ and, in
 * content/<language>/_voices.json, who reads and how each clip turned out.
 */
import { distances, likeness as likenessOf } from "../../src/lib/likeness";
import { lettersOf, wordsOf } from "../../src/lib/words";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIO, textPath, type CatalogText } from "./format.mts";
import { soundIn } from "./rows.mts";

export type Word = { t: string; s: number; e: number };
export type Clip = {
  /** Named after its content, so a new recording is a new file and nobody hears an old copy. */
  file: string;
  by: string;
  seconds: number;
  /** Only in sentences: when each word sounds. */
  words?: Word[];
  /** What the checker understood, and how much it resembles the text (0–1). */
  heard?: string;
  score?: number;
  /** Its place among thirty others when it is compared with other voices: 1 is right (see ear.mts). */
  place?: number;
};
export type Reader = { model: string; voice: string; speed: number };
/** Everything is read by all the readers, so that no one learns a word from one mistake. */
export type Voices = { readers: Reader[]; clips: Record<string, Clip[]> };

/** Chosen by comparing how seven voices pronounce the same words: see docs/MODELS.md. */
export const READERS: Reader[] = [
  { model: "google/gemini-3.8-flash-tts", voice: "Kore", speed: 1 },
  { model: "google/gemini-3.8-flash-lite-tts", voice: "Puck", speed: 1 },
];

export const readerName = (r: Reader) => `${r.model}/${r.voice}/${r.speed}`;
export const audioFile = (lang: string, file: string) => join(AUDIO, lang, file);

export function readVoices(lang: string): Voices | null {
  const file = textPath(lang, "_voices");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

export function writeVoices(lang: string, { readers, clips }: Voices) {
  const rows = Object.entries(clips).sort(([a], [b]) => (a < b ? -1 : 1));
  const lines = rows.map(([text, list]) => `    ${JSON.stringify(text)}: [\n${list.map((c) => `      ${JSON.stringify(c)}`).join(",\n")}\n    ]`);
  const who = readers.map((r) => `    ${JSON.stringify(r)}`).join(",\n");
  writeFileSync(textPath(lang, "_voices"), `{\n  "readers": [\n${who}\n  ],\n  "clips": {\n${lines.join(",\n")}\n  }\n}\n`);
}

export function saveAudio(lang: string, mp3: Buffer): string {
  const file = `${createHash("sha1").update(mp3).digest("hex").slice(0, 16)}.mp3`;
  mkdirSync(join(AUDIO, lang), { recursive: true });
  writeFileSync(audioFile(lang, file), mp3);
  return file;
}

/** Deletes the recordings that a better one has replaced. */
export function forgetUnused(lang: string, voices: Voices) {
  const used = new Set(Object.values(voices.clips).flat().map((c) => c.file));
  for (const f of readdirSync(join(AUDIO, lang))) if (/^[0-9a-f]{16}\.mp3$/.test(f) && !used.has(f)) unlinkSync(audioFile(lang, f));
}

/**
 * `card`: it goes alone, so it is judged by its sound. `say`: what the voices are given to read, if it isn't
 * the text. In the lessons that teach to read, `sound` is how it is read and `row` the letters it is recited with.
 */
export type Said = { text: string; card: boolean; phrase: boolean; say?: string; sound?: string; row?: string };
/** Everything that has to be said, in the order it is learned: sentences, and cards on their own. */
export function toSay(texts: CatalogText[], lang: string): Said[] {
  const all = new Map<string, Said>();
  for (const t of texts) {
    const letters = t.kind === "letters";
    for (const s of t.sentences) {
      const row = letters && s.page === 1 && lettersOf(s.text).length <= 2 ? t.slug : undefined;
      // A letter seen again in a later lesson is already recited.
      if (letters && all.has(s.text)) continue;
      all.set(s.text, { text: s.text, card: letters, phrase: t.kind === "phrases", ...(s.say && { say: s.say }), ...(letters && { sound: s.say ?? soundIn(lang, s.text, s.reading) }), ...(row && { row }) });
    }
    for (const i of t.items) if (!all.has(i.text)) all.set(i.text, { text: i.text, card: true, phrase: false });
  }
  return [...all.values()];
}

/** The clip of a text by one of the readers. */
export const clipBy = (voices: Voices | null, text: string, reader: Reader): Clip | null =>
  voices?.clips[text]?.find((c) => c.by === readerName(reader)) ?? null;

/**
 * What a learner hears, one clip per voice. If one of them is doubtful, only the
 * other: better one voice than a word learned wrong. A former reader stands in
 * until the current ones have read it.
 */
export function clipsOf(voices: Voices | null, text: string): Clip[] {
  const now = (voices?.readers ?? []).flatMap((r) => clipBy(voices, text, r) ?? []);
  const sure = now.filter((c) => !doubtful(text, c));
  return sure.length ? sure : now.length ? now : (voices?.clips[text]?.slice(0, 1) ?? []);
}

/** How the checker writes small numbers, against how the texts spell them. */
const NUMBERS: Record<string, string[]> = {
  da: ["nul", "en", "to", "tre", "fire", "fem", "seks", "syv", "otte", "ni", "ti", "elleve", "tolv"],
};

function letters(s: string, lang: string): string {
  return s
    .toLocaleLowerCase(lang)
    .replace(lang === "da" ? /\bkl\./g : /$^/g, "klokken")
    .replace(/\d+/g, (n) => NUMBERS[lang]?.[Number(n)] ?? n)
    .normalize("NFC")
    .replace(/é/g, "e")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** 1 when the checker heard exactly the text, 0 when nothing coincides. */
export const likeness = (text: string, heard: string, lang: string) => likenessOf(letters(text, lang), letters(heard, lang));

/**
 * When each word on the screen sounds, from the words the checker heard. They
 * may be split differently ("kyllinge suppe"), so they are matched letter by letter.
 */
export function timeWords(text: string, heard: { word: string; start: number; end: number }[], lang: string): Word[] | undefined {
  const shown = wordsOf(text, lang);
  const from: { c: string; s: number; e: number }[] = heard.flatMap((w) => {
    const cs = [...letters(w.word, lang)];
    const each = (w.end - w.start) / cs.length;
    return cs.map((c, i) => ({ c, s: w.start + i * each, e: w.start + (i + 1) * each }));
  });
  const owner = shown.flatMap((w, i) => [...letters(w, lang)].map((c) => ({ c, i })));
  const [a, b] = [owner.map((x) => x.c).join(""), from.map((x) => x.c).join("")];
  if (!a || !b) return undefined;
  const d = distances(a, b);
  const words: (Word | null)[] = shown.map(() => null);
  for (let i = a.length, j = b.length; i > 0 && j > 0; ) {
    if (d[i][j] === d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      const w = words[owner[i - 1].i];
      const t = from[j - 1];
      words[owner[i - 1].i] = { t: shown[owner[i - 1].i], s: t.s, e: w?.e ?? t.e };
      i--;
      j--;
    } else if (d[i][j] === d[i - 1][j] + 1) i--;
    else j--;
  }
  // A little word that wasn't heard is no problem; many are another sentence.
  if (words.filter((w, i) => !w && letters(shown[i], lang)).length > shown.length / 5) return undefined;
  const round = (n: number) => Math.round(n * 100) / 100;
  let last = 0;
  return words.map((w, i) => {
    // What has no sound of its own (a dash, a word nobody heard) goes with what came before.
    const out = w ? { t: w.t, s: round(w.s), e: round(w.e) } : { t: shown[i], s: last, e: last };
    last = out.e;
    return out;
  });
}

/** Something long is easy to transcribe; a lone word is better judged by its sound. */
const LONG = 15;
/** Worth hearing again: misunderstood, unlike the other voices, or far too long or short for what it says. */
export function doubtful(text: string, clip: Pick<Clip, "score" | "seconds" | "place">): boolean {
  const perSecond = text.length / clip.seconds;
  if (perSecond > 30 || (perSecond < 3 && clip.seconds > 2.5) || (clip.place ?? 1) > 2) return true;
  if (clip.score === undefined) return clip.place === undefined;
  return clip.score < (text.length > LONG ? 0.85 : clip.place ? 0.4 : 0.7);
}
