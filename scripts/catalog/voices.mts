/**
 * The voices of a language: the mp3 files in content/audio/<language>/ and, in
 * content/<language>/_voices.json, who reads and how each clip turned out.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIO, textPath, type CatalogText } from "./format.mts";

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
};
export type Reader = { model: string; voice: string; speed: number };
export type Voices = Reader & { clips: Record<string, Clip> };

export const readerName = (r: Reader) => `${r.model}/${r.voice}/${r.speed}`;
export const audioFile = (lang: string, file: string) => join(AUDIO, lang, file);

export function readVoices(lang: string): Voices | null {
  const file = textPath(lang, "_voices");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

export function writeVoices(lang: string, { clips, ...reader }: Voices) {
  const rows = Object.entries(clips).sort(([a], [b]) => (a < b ? -1 : 1));
  const lines = rows.map(([text, clip]) => `    ${JSON.stringify(text)}: ${JSON.stringify(clip)}`);
  writeFileSync(
    textPath(lang, "_voices"),
    `${JSON.stringify(reader, null, 2).replace(/\n}$/, "")},\n  "clips": {\n${lines.join(",\n")}\n  }\n}\n`,
  );
}

export function saveAudio(lang: string, mp3: Buffer): string {
  const file = `${createHash("sha1").update(mp3).digest("hex").slice(0, 16)}.mp3`;
  mkdirSync(join(AUDIO, lang), { recursive: true });
  writeFileSync(audioFile(lang, file), mp3);
  return file;
}

/** Deletes the recordings that a better one has replaced. */
export function forgetUnused(lang: string, voices: Voices) {
  const used = new Set(Object.values(voices.clips).map((c) => c.file));
  for (const f of readdirSync(join(AUDIO, lang))) if (/^[0-9a-f]{16}\.mp3$/.test(f) && !used.has(f)) unlinkSync(audioFile(lang, f));
}

/** Everything that has to be said: sentences, and cards on their own. */
export function toSay(texts: CatalogText[]): { text: string; card: boolean }[] {
  const all = new Map<string, boolean>();
  for (const t of texts) for (const i of t.items) all.set(i.text, true);
  for (const t of texts) for (const s of t.sentences) all.set(s.text, false);
  return [...all].map(([text, card]) => ({ text, card }));
}

/** The clip of a text, if it is recorded by the current reader. */
export function clipOf(voices: Voices | null, text: string): Clip | null {
  const clip = voices?.clips[text];
  return clip && clip.by === readerName(voices!) ? clip : null;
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

/** Edit distances between every beginning of a and every beginning of b. */
function distances(a: string, b: string): number[][] {
  const d = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    d[i] = [i];
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d;
}

/** 1 when the checker heard exactly the text, 0 when nothing coincides. */
export function likeness(text: string, heard: string, lang: string): number {
  const [a, b] = [letters(text, lang), letters(heard, lang)];
  if (!a.length && !b.length) return 1;
  return Math.round((1 - distances(a, b)[a.length][b.length] / Math.max(a.length, b.length)) * 100) / 100;
}

/**
 * When each word on the screen sounds, from the words the checker heard. They
 * may be split differently ("kyllinge suppe"), so they are matched letter by letter.
 */
export function timeWords(text: string, heard: { word: string; start: number; end: number }[], lang: string): Word[] | undefined {
  const shown = text.split(/\s+/).filter(Boolean);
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

/** Worth hearing again: misunderstood, or far too long or short for what it says. */
export function doubtful(text: string, clip: Pick<Clip, "score" | "seconds">): boolean {
  const perSecond = text.length / clip.seconds;
  return (clip.score ?? 0) < (text.length > 15 ? 0.85 : 0.7) || perSecond > 30 || (perSecond < 3 && clip.seconds > 2.5);
}
