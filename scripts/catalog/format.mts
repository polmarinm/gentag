/**
 * The catalog: one JSON file per text in content/<language>/, reviewed by hand
 * and published to the database with publish.mts. See content/README.md.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lettersOf } from "../../src/lib/words";

export const ROOT = join(import.meta.dirname, "../..");
export const CONTENT = join(ROOT, "content");
/** Downloaded pages and pictures. Can be deleted: they are fetched again. */
export const CACHE = join(CONTENT, ".cache");
/** Generated voices, by language. They cost money: don't delete them. */
export const AUDIO = join(CONTENT, "audio");

/** Languages every text is translated into. */
export const BASES = ["en", "es"] as const;
export type Base = (typeof BASES)[number];
export type ByBase = Record<Base, string>;

export type CatalogSentence = ByBase & {
  /** Page of the story, or block of phrases. */
  page: number;
  text: string;
  /** Story picture ("0009/02") or, for phrases, an emoji. */
  image?: string;
  emoji?: string;
  /** Where a phrase was taken from, e.g. "tatoeba:12345". */
  from?: string;
  /** What the voices are given instead, when they would read it another way. */
  say?: string;
  /** How it is read, in languages with other letters: "{私|わたし}は…" (see src/lib/reading.ts). */
  reading?: string;
};

export type CatalogItem = ByBase & {
  /** Index of the sentence it comes from. */
  s: number;
  text: string;
  kind: "word" | "phrase" | "clause";
  reading?: string;
};

export type CatalogText = {
  slug: string;
  /** Letters teach to read: each letter is a sentence that "means" its sound, and then come words that use them. */
  kind: "story" | "phrases" | "letters";
  level: number;
  title: string;
  titles: ByBase;
  cover?: string;
  emoji?: string;
  source: string;
  source_url: string;
  license: string;
  credits: Record<string, string>;
  sentences: CatalogSentence[];
  items: CatalogItem[];
};

export const textPath = (lang: string, slug: string) => join(CONTENT, lang, `${slug}.json`);

/** One sentence or card per line, so a review reads like a table. */
export function writeText(lang: string, t: CatalogText) {
  mkdirSync(join(CONTENT, lang), { recursive: true });
  const { sentences, items, ...head } = t;
  const rows = (list: object[]) => (list.length ? `[\n${list.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]` : "[]");
  const top = JSON.stringify(head, null, 2).replace(/\n}$/, "");
  writeFileSync(textPath(lang, t.slug), `${top},\n  "sentences": ${rows(sentences)},\n  "items": ${rows(items)}\n}\n`);
}

const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));

/** The slugs of a language in the order they are learned (content/<language>/_path.json). */
export function readPath(lang: string): string[] {
  const file = textPath(lang, "_path");
  return existsSync(file) ? readJson(file) : [];
}

/** Texts in the order of the path; the ones missing from it go last. */
export function readTexts(lang: string): CatalogText[] {
  const dir = join(CONTENT, lang);
  if (!existsSync(dir)) return [];
  const path = readPath(lang);
  const place = (t: CatalogText) => (path.includes(t.slug) ? path.indexOf(t.slug) : path.length);
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
    .map((f) => readJson(join(dir, f)) as CatalogText)
    .sort((a, b) => place(a) - place(b));
}

const LETTER = /[\p{L}\p{N}]/u;
/** A reading without the reading: the text it belongs to. */
const plain = (reading: string) => reading.replace(/\{([^{|}]+)\|[^{|}]+\}/g, "$1");
/** The words alone, to tell whether two cards ask for the same thing. */
export const bare = (s: string) => s.toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

/** Everything that would reach a learner broken or incomplete. Empty when it can be published. */
export function problems(texts: CatalogText[], path: string[], spaced = true): string[] {
  const out: string[] = [];
  const slugs = texts.map((t) => t.slug);
  for (const s of path) if (!slugs.includes(s)) out.push(`_path: ${s} doesn't exist`);
  if (new Set(path).size !== path.length) out.push("_path: a text appears twice");
  const taught = new Map<string, string>();
  for (const t of texts) {
    const bad = (what: string) => out.push(`${t.slug}: ${what}`);
    if (!path.includes(t.slug)) bad("is not in _path.json");
    if (!(t.level >= 1 && t.level <= 5)) bad(`level ${t.level}`);
    if (!t.title || BASES.some((b) => !t.titles[b]?.trim())) bad("title without translation");
    if (!t.cover && !t.emoji) bad("no cover");
    if (!t.source || !t.license || !t.credits.author) bad("no source, license or author");
    if (!t.sentences.length) bad("no sentences");
    t.sentences.forEach((s, i) => {
      if (!s.text?.trim() || BASES.some((b) => !s[b]?.trim())) bad(`sentence ${i} without translation`);
      if (!s.image && !s.emoji && !(t.kind === "letters" && lettersOf(s.text).length < 3)) bad(`sentence ${i} without picture`);
      if (s.reading && plain(s.reading) !== s.text) bad(`sentence ${i}: the reading is of another text`);
      if (t.kind === "phrases" && !s.from) bad(`sentence ${i} without source`);
    });
    if (t.items.length < 3) bad(`only ${t.items.length} cards`);
    for (const it of t.items) {
      const sentence = t.sentences[it.s]?.text.toLocaleLowerCase();
      const at = sentence?.indexOf(it.text.toLocaleLowerCase()) ?? -1;
      if (at < 0) bad(`card "${it.text}" is not in sentence ${it.s}`);
      else if (spaced && (LETTER.test(sentence![at - 1] ?? "") || LETTER.test(sentence![at + it.text.length] ?? "")))
        bad(`card "${it.text}" cuts a word`);
      if (!["word", "phrase", "clause"].includes(it.kind)) bad(`card "${it.text}": kind ${it.kind}`);
      if (BASES.some((b) => !it[b]?.trim())) bad(`card "${it.text}" without translation`);
      const before = taught.get(bare(it.text));
      if (before) bad(`card "${it.text}" is already in ${before}`);
      taught.set(bare(it.text), t.slug);
    }
  }
  return out;
}
