import { likeness } from "./likeness";
import { tokenize } from "./diff";
import { language } from "./languages";
import { asItSounds, bare, hiragana, wordsIn, wordsWith } from "./reading";
import type { Item, Sentence, TextStep } from "./types";
import { glueOf, lettersOf, wordsOf } from "./words";

/**
 * Turns a text into exercises. Everything comes from the text itself: its
 * sentences, pictures, translations and cards. Nothing is invented and nothing
 * needs the network. Sentences are referred to by their index.
 */
export type Exercise =
  /** See it, hear it, tap what you don't know. */
  | { kind: "meet"; s: number }
  /** Hear it (or read what it means) and choose between a few. */
  | { kind: "choose"; s: number; ask: "sound" | "meaning"; show: "picture" | "meaning" | "sentence"; options: number[] }
  /** Which word is missing? */
  | { kind: "gap"; s: number; at: number; options: string[] }
  | { kind: "order"; s: number; tiles: string[] }
  /** Write it letter by letter, without a keyboard of that language. */
  | { kind: "spell"; s: number; tiles: string[] }
  /** Write what you hear. */
  | { kind: "write"; s: number }
  /** Say it from memory, with the picture as the only help. */
  | { kind: "recall"; s: number };

export const CORE_STEPS = ["listen", "understand", "build"] as const satisfies readonly TextStep[];
/** For whoever wants more: they don't hold up the path. Writing and saying it by heart come long after understanding it. */
export const EXTRA_STEPS = ["produce", "recite"] as const satisfies readonly TextStep[];
export const STEPS = [...CORE_STEPS, ...EXTRA_STEPS] as const satisfies readonly TextStep[];

/** Longer steps stop being a couple of minutes. */
const PER_STEP = 8;
/** Writing on a phone is slower than tapping. */
const WRITTEN = 5;
const MAX_TILES = 7;
/** Below this, "order the words" has nothing to order. */
const MIN_WORDS = 3;
/** What fits on the screen to spell with, and how many of them don't belong. */
const MAX_LETTERS = 8;
const DECOYS = 3;

type Source = Pick<Sentence, "content" | "translation" | "image_path" | "emoji"> & Partial<Pick<Sentence, "reading" | "start_s">>;
type Random = () => number;

/** `only`: the ones to practise, when it is a lesson of a longer text. What they are mixed with comes from all of it. */
export function buildStep(step: TextStep, sentences: Source[], lang: string, random: Random = Math.random, only?: number[]): Exercise[] {
  const all = only ?? sentences.map((_, i) => i);
  switch (step) {
    case "listen":
      return all.map((s) => ({ kind: "meet", s }));
    case "recite":
      return all.map((s) => ({ kind: "recall", s }));
    case "understand":
      return sample(distinct(sentences, all), PER_STEP, random).map((s, n) => understand(sentences, s, n, lang, random));
    case "build":
      return sample(distinct(sentences, all), PER_STEP, random).map((s, n) => build(sentences, s, n, lang, random));
    case "produce":
      return sample(distinct(sentences, all), WRITTEN, random).map((s) => produce(sentences, s, lang, random));
  }
}

/** Languages written with other letters: reading them is half the work. */
const otherLetters = (lang: string) => !!language(lang).reads;

function understand(sentences: Source[], s: number, n: number, lang: string, random: Random): Exercise {
  if (otherLetters(lang) && n % 2) {
    return { kind: "choose", s, ask: "sound", show: "sentence", options: among(sentences, s, (x) => x.content, 2, random) };
  }
  // Two moments of the same scene look too much alike to choose between them.
  if (sentences[s].image_path && sentences[s].start_s == null && n % 2 === 0 && others(sentences, s, (x) => x.image_path).length >= 3)
    return { kind: "choose", s, ask: "sound", show: "picture", options: among(sentences, s, (x) => x.image_path, 3, random) };
  // Not translated yet: what was said can still be recognised in writing.
  if (!sentences[s].translation || others(sentences, s, (x) => x.translation).length < 2)
    return { kind: "choose", s, ask: "sound", show: "sentence", options: among(sentences, s, (x) => x.content, 2, random) };
  return { kind: "choose", s, ask: "sound", show: "meaning", options: among(sentences, s, (x) => x.translation, 2, random) };
}

function build(sentences: Source[], s: number, n: number, lang: string, random: Random): Exercise {
  const words = wordsIn(sentences[s], lang);
  if (words.length < MIN_WORDS) {
    const letters = lettersOf(sentences[s].content);
    if (otherLetters(lang) && n % 2 && letters.length > 1 && letters.length <= MAX_LETTERS) return spell(sentences, s, random);
    return { kind: "choose", s, ask: sentences[s].translation ? "meaning" : "sound", show: "sentence", options: among(sentences, s, (x) => x.content, 2, random) };
  }
  if (n % 2) {
    const gap = missingWord(sentences, s, lang, random);
    if (gap) return gap;
  }
  return order(sentences, s, lang, random);
}

const order = (sentences: Source[], s: number, lang: string, random: Random): Exercise =>
  ({ kind: "order", s, tiles: shuffleApart(tilesOf(sentences[s], lang), random) });

/** Writing needs a keyboard with those letters, and few phones have one: here they are tapped. */
function produce(sentences: Source[], s: number, lang: string, random: Random): Exercise {
  if (!otherLetters(lang)) return { kind: "write", s };
  if (lettersOf(sentences[s].content).length <= MAX_LETTERS) return spell(sentences, s, random);
  return wordsIn(sentences[s], lang).length >= MIN_WORDS ? order(sentences, s, lang, random) : { kind: "write", s };
}

/** Its letters and a few more from the same text. */
function spell(sentences: Source[], s: number, random: Random): Exercise {
  const right = lettersOf(sentences[s].content);
  const more = [...new Set(sentences.flatMap((x) => lettersOf(x.content)))].filter((l) => !right.includes(l));
  return { kind: "spell", s, tiles: shuffleApart([...right, ...pick(more, DECOYS, random)], random) };
}

export const spellIsRight = (content: string, tiles: string[]) => lettersOf(content).join("") === tiles.join("");

/** Hides a word worth thinking about, among others of the same text. */
function missingWord(sentences: Source[], s: number, lang: string, random: Random): Exercise | null {
  const words = wordsIn(sentences[s], lang);
  const longest = Math.max(...words.map((w) => bare(w).length));
  const good = words.flatMap((w, i) => (bare(w).length >= Math.min(3, longest) ? [i] : []));
  if (!good.length) return null;
  const at = good[Math.floor(random() * good.length)];
  const right = bare(words[at]);
  const here = new Set(words.map((w) => same(w)));
  const candidates = [...new Map(sentences.flatMap((x) => wordsIn(x, lang)).map((w) => [same(w), bare(w)])).entries()]
    .filter(([key, w]) => key && !here.has(key) && (w.length > 1 || longest < 2))
    // The closest in length: a very short or very long one gives the answer away.
    .sort(([, a], [, b]) => Math.abs(a.length - right.length) - Math.abs(b.length - right.length))
    .slice(0, 6)
    .map(([, w]) => (startsBig(right) ? w : w.toLocaleLowerCase()));
  if (candidates.length < 2) return null;
  return { kind: "gap", s, at, options: shuffle([right, ...pick(candidates, 2, random)], random) };
}

/** The words, without punctuation. Long sentences come in pieces of two or more. */
export function tilesOf(sentence: Pick<Source, "content" | "reading">, lang: string): string[] {
  const words = wordsIn(sentence, lang).map(bare).filter(Boolean);
  const size = Math.max(1, Math.ceil(words.length / MAX_TILES));
  return Array.from({ length: Math.ceil(words.length / size) }, (_, i) => words.slice(i * size, (i + 1) * size).join(glueOf(lang)));
}

export const orderIsRight = (sentence: Pick<Source, "content" | "reading">, tiles: string[], lang: string) => same(tilesOf(sentence, lang).join(" ")) === same(tiles.join(" "));

/**
 * Accents and spelling count, capitals and full stops don't. "close" is a slip,
 * not a mistake. Written as it sounds is also right: わたし for 私.
 */
export function judgeWriting(content: string, answer: string, lang: string, reading: string | null = null): "right" | "close" | "wrong" {
  const clean = (x: string) => tokenize(x, lang).map(same).join(language(lang).noSpaces ? "" : " ");
  const ways = [content, ...(lang === "ja" ? [asItSounds(content, reading)] : [])].map(clean);
  const b = clean(answer);
  if (ways.includes(b) || (lang === "ja" && ways.some((w) => hiragana(w) === hiragana(b)))) return "right";
  return Math.max(...ways.map((w) => likeness(w, b))) >= 0.85 ? "close" : "wrong";
}

/** The first letter of each word: "H___ v_____." */
export const hintOf = (content: string) => content.replace(/(\p{L})(\p{L}*)/gu, (_, first: string, rest: string) => first + "_".repeat(rest.length));

export type Piece = { text: string; item: Item | null; word: boolean };

/** The sentence cut into words and spaces, each knowing the card it belongs to. */
export function piecesOf({ content, reading }: Pick<Sentence, "content" | "reading">, items: Item[], lang: string): Piece[] {
  const pieces: Piece[] = wordsWith(content, reading, lang).map((b) => ({ ...b, item: null }));
  const words = pieces.flatMap((p, i) => (p.word ? [{ at: i, key: same(p.text) }] : []));
  // The longest first: "god morgen" before "god".
  for (const item of [...items].sort((a, b) => b.target.length - a.target.length)) {
    if (language(lang).noSpaces) {
      claim(pieces, content.indexOf(item.target), item);
      continue;
    }
    const wanted = wordsOf(item.target, lang).map(same).filter(Boolean);
    if (!wanted.length) continue;
    const start = words.findIndex((_, i) => wanted.every((w, j) => words[i + j]?.key === w && !pieces[words[i + j].at].item));
    if (start < 0) continue;
    for (let i = words[start].at; i <= words[start + wanted.length - 1].at; i++) pieces[i].item = item;
  }
  return pieces;
}

/** Without spaces there are no words to compare: the card is a stretch of the sentence. */
function claim(pieces: Piece[], from: number, item: Item) {
  if (from < 0) return;
  let at = 0;
  const mine = pieces.filter((p) => {
    const start = at;
    at += p.text.length;
    return start < from + item.target.length && at > from;
  });
  if (mine.every((p) => !p.item)) mine.forEach((p) => (p.item = item));
}

/** A word, or a sentence, as it is compared: neither capitals nor punctuation. */
export const same = (w: string) => w.normalize("NFC").toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, "").trim();
const startsBig = (w: string) => w[0] !== w[0]?.toLocaleLowerCase();

/** One of each: a story can repeat a sentence, and asking twice is no exercise. */
function distinct(sentences: Source[], among: number[]): number[] {
  const seen = new Set<string>();
  return among.flatMap((i) => {
    const key = same(sentences[i].content);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [i];
  });
}

/** The right one and `n` more, shuffled. A letter goes with letters and a word with words: the odd one out would give it away. */
function among(sentences: Source[], s: number, field: (x: Source) => string | null, n: number, random: Random): number[] {
  const rest = others(sentences, s, field);
  const pictured = (i: number) => !!(sentences[i].image_path ?? sentences[i].emoji);
  const [alike, odd] = [rest.filter((i) => pictured(i) === pictured(s)), rest.filter((i) => pictured(i) !== pictured(s))];
  return shuffle([s, ...[...shuffle(alike, random), ...shuffle(odd, random)].slice(0, n)], random);
}

/** Sentences that can't be mistaken for this one, neither by what they say nor by `field`. */
function others(sentences: Source[], s: number, field: (x: Source) => string | null): number[] {
  const mine = sentences[s];
  const taken = new Set([field(mine)]);
  return sentences.flatMap((x, i) => {
    const value = field(x);
    if (i === s || !value || taken.has(value) || same(x.content) === same(mine.content) || (x.translation && x.translation === mine.translation)) return [];
    taken.add(value);
    return [i];
  });
}

export function shuffle<X>(list: X[], random: Random = Math.random): X[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Never comes out already solved. */
function shuffleApart(list: string[], random: Random): string[] {
  for (let i = 0; i < 5; i++) {
    const out = shuffle(list, random);
    if (out.some((x, j) => x !== list[j])) return out;
  }
  return [...list].reverse();
}

const pick = <X,>(list: X[], n: number, random: Random) => shuffle(list, random).slice(0, n);
/** Some of them, in their order: the story still makes sense. */
const sample = (list: number[], n: number, random: Random) => pick(list, n, random).sort((a, b) => a - b);
