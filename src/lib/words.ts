/** Cutting a text into words, also in the languages that write them all together. */
import { language } from "./languages";

/** Joined, the bits are the text again. Punctuation goes with its word. */
export type Bit = { text: string; word: boolean };

const segmenters = new Map<string, Intl.Segmenter>();
function segmenter(lang: string): Intl.Segmenter {
  const known = segmenters.get(lang);
  if (known) return known;
  const s = new Intl.Segmenter(lang, { granularity: "word" });
  segmenters.set(lang, s);
  return s;
}

export function bitsOf(text: string, lang: string): Bit[] {
  if (!language(lang).noSpaces) return text.split(/(\s+)/).filter(Boolean).map((x) => ({ text: x, word: !!x.trim() }));
  const bits: Bit[] = [];
  /** An opening quote waits for the word it opens. */
  let opening = "";
  for (const { segment, isWordLike } of segmenter(lang).segment(text)) {
    const last = bits.at(-1);
    if (isWordLike) {
      bits.push({ text: opening + segment, word: true });
      opening = "";
    } else if (!segment.trim()) bits.push({ text: segment, word: false });
    else if (last?.word && !/^[\p{Ps}\p{Pi}]/u.test(segment)) last.text += segment;
    else opening += segment;
  }
  if (opening) bits.push({ text: opening, word: true });
  return bits;
}

export const wordsOf = (text: string, lang: string) => bitsOf(text, lang).flatMap((b) => (b.word ? [b.text] : []));

/**
 * Where some words are in their sentence: what comes before, how they are written
 * there, and what comes after. Null if they aren't there, or if there is nothing else.
 */
export function placeOf(target: string, content: string, lang: string): [string, string, string] | null {
  const wanted = target.trim().replace(/[\p{P}\s]+$/u, "").replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  if (!wanted) return null;
  const [start, end] = language(lang).noSpaces ? ["", ""] : ["(?<![\\p{L}\\p{M}\\p{N}])", "(?![\\p{L}\\p{M}\\p{N}])"];
  const found = new RegExp(`${start}${wanted}${end}`, "iu").exec(content);
  if (!found) return null;
  const [before, after] = [content.slice(0, found.index), content.slice(found.index + found[0].length)];
  return lettersOf(before + after).length ? [before, found[0], after] : null;
}

/** What goes between two words. */
export const glueOf = (lang: string) => (language(lang).noSpaces ? "" : " ");

/** The letters of a text as people see them ("é", "が" and "가" are one), without spaces or punctuation. */
export const lettersOf = (text: string) =>
  [...segmenterOfLetters.segment(text)].map((x) => x.segment).filter((x) => /[\p{L}\p{N}]/u.test(x));
const segmenterOfLetters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
