import type { Sentence } from "./types";

/** Who reads: the two voices in turns, or always the same one. */
export type VoiceChoice = "both" | "first" | "second";

/** One recording of something, and when each of its words sounds. */
export type Take = { path: string; words: Sentence["words"] };

type Voiced = Pick<Sentence, "audio_path" | "audio_path_2"> & Partial<Pick<Sentence, "words" | "words_2">>;

/** What can be heard of a sentence or a card: one recording per voice. */
export function takesOf(x: Voiced, choice: VoiceChoice): Take[] {
  const all = [
    { path: x.audio_path, words: x.words ?? null },
    { path: x.audio_path_2, words: x.words_2 ?? null },
  ].filter((t): t is Take => !!t.path);
  return all.length < 2 || choice === "both" ? all : [all[choice === "first" ? 0 : 1]];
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
