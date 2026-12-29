import type { Item, Sentence } from "./types";
import { wordsOf } from "./words";

/** Who reads: the two voices in turns, or always the same one. */
export type VoiceChoice = "both" | "first" | "second";

/** One recording of something, and when each of its words sounds. `piece`: only that stretch of it, in seconds. */
export type Take = { path: string; words: Sentence["words"]; piece?: { start: number; end: number } };

type Voiced = Pick<Sentence, "audio_path" | "audio_path_2"> & Partial<Pick<Sentence, "words" | "words_2">>;

/** What can be heard of a sentence or a card: one recording per voice. */
export function takesOf(x: Voiced, choice: VoiceChoice): Take[] {
  const all = [
    { path: x.audio_path, words: x.words ?? null },
    { path: x.audio_path_2, words: x.words_2 ?? null },
  ].filter((t): t is Take => !!t.path);
  return all.length < 2 || choice === "both" ? all : [all[choice === "first" ? 0 : 1]];
}

/**
 * Recorded by the voice for when there is little credit, the only one that comes as an
 * mp3. It can't be told the language, so a lone word like "god" comes out in English.
 */
export const isReserve = (path: string) => path.endsWith(".mp3") && !path.startsWith("catalog/");

/** The line of a clip a word comes from. */
export type Line = Pick<Sentence, "words" | "start_s" | "end_s"> & { media_path: string | null };
export const lineOf = ({ sentence }: { sentence?: (Omit<Line, "media_path"> & { text: Pick<Line, "media_path"> }) | null }): Line | null =>
  sentence ? { ...sentence, media_path: sentence.text.media_path } : null;

/** So that cutting doesn't eat the edges of a word. */
const EDGE_S = { before: 0.05, after: 0.12 };
const same = (w: string) => w.toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** When a word, or several in a row, is said in its clip. */
export function momentOf(target: string, { words, start_s, end_s }: Line, lang: string): Take["piece"] | null {
  if (start_s === null || !words) return null;
  const wanted = wordsOf(target, lang).map(same).filter(Boolean);
  const said = words.filter((w) => same(w.t));
  const at = wanted.length ? said.findIndex((_, i) => wanted.every((w, j) => said[i + j] && same(said[i + j].t) === w)) : -1;
  if (at < 0) return null;
  return { start: Math.max(start_s, said[at].s - EDGE_S.before), end: Math.min(end_s ?? Infinity, said[at + wanted.length - 1].e + EDGE_S.after) };
}

/** How a card can be heard: read by a good voice or, failing that, as it was said in the clip it comes from. */
export function soundsOf(item: Pick<Item, "target" | "audio_path" | "audio_path_2">, line: Line | null, lang: string, choice: VoiceChoice): Take[] {
  const all = takesOf(item, choice);
  const good = all.filter((t) => !isReserve(t.path));
  if (good.length) return good;
  const piece = line?.media_path ? momentOf(item.target, line, lang) : null;
  return piece ? [{ path: line!.media_path!, words: null, piece }] : all;
}

/** How a whole sentence can be heard: as it was said in its clip or, if it doesn't come from one, read. */
export function sentenceSounds(s: Voiced & Pick<Sentence, "start_s" | "end_s">, media_path: string | null, choice: VoiceChoice): Take[] {
  return media_path && s.start_s !== null && s.end_s !== null ? [{ path: media_path, words: null, piece: { start: s.start_s, end: s.end_s } }] : takesOf(s, choice);
}

/** Which stretch of a sentence one of its words takes up. They are found in order: the same one can come twice. */
export function spanOf(content: string, words: NonNullable<Sentence["words"]>, i: number): { from: number; to: number } | null {
  let to = 0;
  let from = -1;
  for (const w of words.slice(0, i + 1)) {
    from = content.indexOf(w.t, to);
    if (from < 0) return null;
    to = from + w.t.length;
  }
  return from < 0 ? null : { from, to };
}

/** Which voice was the last to say each thing. */
const last = new Map<string, number>();
let turn = 0;

/**
 * The voices take turns: hearing something again is hearing it from the other
 * one. Asking for it slowly repeats the one you have just heard.
 */
export function nextTake(takes: Take[], slowly = false): Take | undefined {
  if (takes.length < 2) return takes[0];
  const before = last.get(takes[0].path);
  const now = before === undefined ? turn++ % 2 : slowly ? before : 1 - before;
  last.set(takes[0].path, now);
  return takes[now];
}
