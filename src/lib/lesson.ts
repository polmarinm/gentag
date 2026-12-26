import { likeness } from "./likeness";
import { tokenize } from "./diff";
import type { Item, Sentence, TextStep } from "./types";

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
  /** Write what you hear. */
  | { kind: "write"; s: number }
  | { kind: "say"; s: number }
  /** Say it from memory, with the picture as the only help. */
  | { kind: "recall"; s: number };

export const CORE_STEPS = ["listen", "understand", "build", "produce"] as const satisfies readonly TextStep[];
/** By heart comes last and can wait: it doesn't hold up the path. */
export const STEPS = [...CORE_STEPS, "recite"] as const satisfies readonly TextStep[];

/** Longer steps stop being a couple of minutes. */
const PER_STEP = 8;
const MAX_TILES = 7;
/** Below this, "order the words" has nothing to order. */
const MIN_WORDS = 3;

type Source = Pick<Sentence, "content" | "translation" | "image_path" | "emoji">;
type Random = () => number;

export function buildStep(step: TextStep, sentences: Source[], random: Random = Math.random): Exercise[] {
  const all = sentences.map((_, i) => i);
  switch (step) {
    case "listen":
      return all.map((s) => ({ kind: "meet", s }));
    case "recite":
      return all.map((s) => ({ kind: "recall", s }));
    case "understand":
      return sample(distinct(sentences), PER_STEP, random).map((s, n) => understand(sentences, s, n, random));
    case "build":
      return sample(distinct(sentences), PER_STEP, random).map((s, n) => build(sentences, s, n, random));
    case "produce":
      return sample(distinct(sentences), PER_STEP - 2, random).map((s, n) => ({ kind: n % 2 ? "say" : "write", s }));
  }
}

function understand(sentences: Source[], s: number, n: number, random: Random): Exercise {
  const pictures = others(sentences, s, (x) => x.image_path);
  if (sentences[s].image_path && pictures.length >= 3 && n % 2 === 0)
    return { kind: "choose", s, ask: "sound", show: "picture", options: shuffle([s, ...pick(pictures, 3, random)], random) };
  const meanings = others(sentences, s, (x) => x.translation);
  return { kind: "choose", s, ask: "sound", show: "meaning", options: shuffle([s, ...pick(meanings, 2, random)], random) };
}

function build(sentences: Source[], s: number, n: number, random: Random): Exercise {
  const words = sentences[s].content.split(/\s+/).filter(Boolean);
  if (words.length < MIN_WORDS) {
    const rest = others(sentences, s, (x) => x.content);
    return { kind: "choose", s, ask: "meaning", show: "sentence", options: shuffle([s, ...pick(rest, 2, random)], random) };
  }
  if (n % 2) {
    const gap = missingWord(sentences, s, random);
    if (gap) return gap;
  }
  return { kind: "order", s, tiles: shuffleApart(tilesOf(sentences[s].content), random) };
}

/** Hides a word worth thinking about, among others of the same text. */
function missingWord(sentences: Source[], s: number, random: Random): Exercise | null {
  const words = sentences[s].content.split(/\s+/).filter(Boolean);
  const longest = Math.max(...words.map((w) => bare(w).length));
  const good = words.flatMap((w, i) => (bare(w).length >= Math.min(3, longest) ? [i] : []));
  if (!good.length) return null;
  const at = good[Math.floor(random() * good.length)];
  const right = bare(words[at]);
  const here = new Set(words.map((w) => same(w)));
  const candidates = [...new Map(sentences.flatMap((x) => tokenize(x.content)).map((w) => [same(w), bare(w)])).entries()]
    .filter(([key, w]) => !here.has(key) && w.length > 1)
    // The closest in length: a very short or very long one gives the answer away.
    .sort(([, a], [, b]) => Math.abs(a.length - right.length) - Math.abs(b.length - right.length))
    .slice(0, 6)
    .map(([, w]) => (startsBig(right) ? w : w.toLocaleLowerCase()));
  if (candidates.length < 2) return null;
  return { kind: "gap", s, at, options: shuffle([right, ...pick(candidates, 2, random)], random) };
}

/** The words, without punctuation. Long sentences come in pieces of two or more. */
export function tilesOf(content: string): string[] {
  const words = content.split(/\s+/).map(bare).filter(Boolean);
  const size = Math.max(1, Math.ceil(words.length / MAX_TILES));
  return Array.from({ length: Math.ceil(words.length / size) }, (_, i) => words.slice(i * size, (i + 1) * size).join(" "));
}

export const orderIsRight = (content: string, tiles: string[]) => same(tilesOf(content).join(" ")) === same(tiles.join(" "));

/** Accents and spelling count, capitals and full stops don't. "close" is a slip, not a mistake. */
export function judgeWriting(content: string, answer: string): "right" | "close" | "wrong" {
  const [a, b] = [tokenize(content).map(same).join(" "), tokenize(answer).map(same).join(" ")];
  if (a === b) return "right";
  return likeness(a, b) >= 0.85 ? "close" : "wrong";
}

/** The first letter of each word: "H___ v_____." */
export const hintOf = (content: string) => content.replace(/(\p{L})(\p{L}*)/gu, (_, first: string, rest: string) => first + "_".repeat(rest.length));

/** Letters of the text that a foreign keyboard may lack: æ, ø, å… */
export function specialLetters(sentences: Pick<Sentence, "content">[]): string[] {
  const found = new Set(sentences.flatMap((s) => [...s.content.toLocaleLowerCase()].filter((c) => /\p{L}/u.test(c) && !/[a-z]/.test(c))));
  // With hundreds of them it is another script, and it needs its own keyboard.
  return found.size > 12 ? [] : [...found].sort((a, b) => a.localeCompare(b));
}

export type Piece = { text: string; item: Item | null };

/** The sentence cut into words and spaces, each knowing the card it belongs to. */
export function piecesOf(content: string, items: Item[]): Piece[] {
  const pieces: Piece[] = content.split(/(\s+)/).filter(Boolean).map((text) => ({ text, item: null }));
  const words = pieces.flatMap((p, i) => (p.text.trim() ? [{ at: i, key: same(p.text) }] : []));
  // The longest first: "god morgen" before "god".
  for (const item of [...items].sort((a, b) => b.target.length - a.target.length)) {
    const wanted = tokenize(item.target).map(same);
    if (!wanted.length) continue;
    const start = words.findIndex((_, i) => wanted.every((w, j) => words[i + j]?.key === w && !pieces[words[i + j].at].item));
    if (start < 0) continue;
    for (let i = words[start].at; i <= words[start + wanted.length - 1].at; i++) pieces[i].item = item;
  }
  return pieces;
}

const bare = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const same = (w: string) => w.normalize("NFC").toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").trim();
const startsBig = (w: string) => w[0] !== w[0]?.toLocaleLowerCase();

/** One of each: a story can repeat a sentence, and asking twice is no exercise. */
function distinct(sentences: Source[]): number[] {
  const seen = new Set<string>();
  return sentences.flatMap((s, i) => {
    const key = same(s.content);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [i];
  });
}

/** Sentences that can't be mistaken for this one, neither by what they say nor by `field`. */
function others(sentences: Source[], s: number, field: (x: Source) => string | null): number[] {
  const mine = sentences[s];
  const taken = new Set([field(mine)]);
  return sentences.flatMap((x, i) => {
    const value = field(x);
    if (i === s || !value || taken.has(value) || same(x.content) === same(mine.content) || x.translation === mine.translation) return [];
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
