/** Splitting texts into sentences, and editing them without losing their audio. */
import { language } from "./languages";
import type { Segment, Sentence } from "./types";

export type SplitSentence = { content: string; paragraph: number };

/**
 * Abbreviations that end in a dot without ending the sentence, by language:
 * "sig." is an abbreviation in Italian and the end of a sentence in Danish.
 */
const ABBREVIATIONS: Record<string, string[]> = {
  da: ["kl", "ca", "dvs", "bl.a", "f.eks", "hr", "nr", "dr", "osv"],
  nb: ["kl", "ca", "dvs", "bl.a", "f.eks", "hr", "nr", "dr", "osv"],
  sv: ["kl", "ca", "dvs", "bl.a", "t.ex", "nr", "dr", "osv"],
  de: ["ca", "bzw", "z.b", "d.h", "usw", "hr", "fr", "nr", "dr", "str"],
  nl: ["ca", "bijv", "d.w.z", "enz", "dhr", "mevr", "nr", "dr"],
  en: ["mr", "mrs", "ms", "dr", "st", "vs", "e.g", "i.e", "etc"],
  es: ["sr", "sra", "srta", "dr", "dra", "ud", "uds", "p.ej", "etc"],
  ca: ["sr", "sra", "dr", "dra", "p.ex", "etc"],
  fr: ["m", "mme", "mlle", "dr", "etc"],
  it: ["sig", "dott", "dr", "ecc"],
  pt: ["sr", "sra", "dr", "dra", "etc"],
};

const endsInAbbreviation = (s: string, lang: string) => {
  const m = /(?:^|[\s(“"«])([\p{L}.]+)\.\s*$/u.exec(s);
  return !!m && !!ABBREVIATIONS[lang]?.includes(m[1].toLocaleLowerCase());
};
/** «“Kom!” sagde hun.» is one sentence: what follows the quote is lower case. */
const continues = (s: string) => /^[\s"“”„'’«»)\]]*\p{Ll}/u.test(s);

/** Every line is a paragraph (or a line of dialogue); each is split into sentences. */
export function splitSentences(text: string, lang: string): SplitSentence[] {
  const segmenter = new Intl.Segmenter(lang || "en", { granularity: "sentence" });
  const out: SplitSentence[] = [];
  text
    .split(/[\r\n]+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .forEach((line, paragraph) => {
      const parts: string[] = [];
      for (const { segment } of segmenter.segment(line)) {
        const previous = parts[parts.length - 1];
        if (previous !== undefined && (continues(segment) || endsInAbbreviation(previous, lang)))
          parts[parts.length - 1] = previous + segment;
        else parts.push(segment);
      }
      // 言いました。「 leaves the quote that opens behind: it belongs to what comes next.
      for (let i = 0; i < parts.length - 1; i++) {
        const opens = /[「『（〈《“«¿¡(]+\s*$/u.exec(parts[i])?.[0];
        if (opens && opens.length < parts[i].length) [parts[i], parts[i + 1]] = [parts[i].slice(0, -opens.length), opens + parts[i + 1]];
      }
      for (const p of parts) if (/[\p{L}\p{N}]/u.test(p)) out.push({ content: p.trim(), paragraph });
    });
  return out;
}

export function joinSentences(sentences: SplitSentence[], lang: string): string {
  const glue = language(lang).noSpaces ? "" : " ";
  let out = "";
  sentences.forEach((s, i) => {
    if (i > 0) out += s.paragraph !== sentences[i - 1].paragraph ? "\n" : glue;
    out += s.content;
  });
  return out;
}

const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "").length;

/**
 * For the models that don't say when each word sounds, and put several sentences
 * in one piece: each gets its share of the time, by its length.
 */
export function splitSegments(segments: Segment[], lang: string): Segment[] {
  return segments.flatMap((seg) => {
    const parts = splitSentences(seg.text, lang);
    if (parts.length < 2) return seg.text.trim() ? [{ ...seg, text: seg.text.trim() }] : [];
    const total = letters(seg.text);
    /** When the letter number `n` starts to sound. */
    const at = (n: number) => seg.start + ((seg.end - seg.start) * n) / total;
    let from = 0;
    return parts.map((p, i) => {
      const start = i ? at(from) : seg.start;
      from += letters(p.content);
      return { start, end: i < parts.length - 1 ? at(from) : seg.end, text: p.content };
    });
  });
}

export type Heard = { word: string; start: number; end: number; confidence?: number };
export type ClipLine = { content: string; start: number; end: number; words: NonNullable<Sentence["words"]> };

/** Below this, who was listening wasn't sure either. */
const SURE = 0.7;
/** A line you can hold in your head. */
const LONG_LINE = 12;
/** A silence that ends a line, and one where a long line may be cut, in seconds. */
const PAUSE = 1.5;
const BREATH = 0.25;
/** Air around what is said: cut flush, the first sound gets lost. */
const BEFORE = 0.15;
const AFTER = 0.3;

/**
 * What was heard in a recording, in lines short enough to learn, each with its
 * own time: one per sentence, and long ones cut where the speaker takes a breath.
 */
export function linesOf(heard: Heard[], lang: string): ClipLine[] {
  const words = onlySaid(heard.map((w) => ({ ...w, word: w.word.trim() })).filter((w) => w.word));
  const glue = language(lang).noSpaces ? "" : " ";
  const runs: Heard[][] = [];
  let at = 0;
  for (const { content } of splitSentences(words.map((w) => w.word).join(glue), lang)) {
    const run: Heard[] = [];
    for (let left = letters(content); at < words.length && (left > 0 || !letters(words[at].word)); at++) {
      run.push(words[at]);
      left -= letters(words[at].word);
    }
    if (run.length) runs.push(...atPauses(run).flatMap(shorter));
  }
  return runs.map((run, i) => {
    const [first, last] = [run[0], run[run.length - 1]];
    const [before, after] = [runs[i - 1]?.at(-1), runs[i + 1]?.[0]];
    return {
      content: run.map((w) => w.word).join(glue),
      start: Math.max(0, before?.end ?? 0, first.start - BEFORE),
      end: Math.max(last.end, Math.min(after?.start ?? Infinity, last.end + AFTER)),
      words: run.map((w) => ({ t: w.word, s: w.start, e: w.end, ...((w.confidence ?? 1) < SURE && { unsure: true as const }) })),
    };
  });
}

/** Without what isn't words: [laughter], (music). */
function onlySaid(heard: Heard[]): Heard[] {
  let inside = false;
  return heard.filter(({ word }) => {
    const opens = /^[[(]/.test(word);
    const closes = /[\])][.,!?…]*$/.test(word);
    const noise = inside || opens;
    inside = noise && !closes;
    return !noise;
  });
}

function atPauses(run: Heard[]): Heard[][] {
  const out: Heard[][] = [[]];
  run.forEach((w, i) => {
    if (i && w.start - run[i - 1].end > PAUSE) out.push([]);
    out[out.length - 1].push(w);
  });
  return out;
}

/** Cut at a comma or a breath, the closest to the middle, and again if it is still long. */
function shorter(run: Heard[]): Heard[][] {
  if (run.length <= LONG_LINE) return [run];
  const places = run.flatMap((w, i) => (i > 1 && i < run.length - 2 && (/[,;:–—]$/.test(run[i - 1].word) || w.start - run[i - 1].end >= BREATH) ? [i] : []));
  if (!places.length) return [run];
  const middle = run.length / 2;
  const at = places.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
  return [...shorter(run.slice(0, at)), ...shorter(run.slice(at))];
}

const TITLE_MAX = 40;
/** What a text is called when nobody gave it a name: how it begins. */
export function titleOf(content: string): string {
  const line = content.split(/[\r\n]+/).map((l) => l.replace(/^[\s–—\-•"“”«»„]+/u, "").trim()).find((l) => /[\p{L}\p{N}]/u.test(l)) ?? "";
  if (line.length <= TITLE_MAX) return line;
  const cut = line.slice(0, TITLE_MAX);
  // Whole words, where there are spaces to tell them apart.
  return `${cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : cut}…`;
}

export function newSentence(textId: string, s: SplitSentence, extra: Partial<Sentence> = {}): Sentence {
  return {
    id: crypto.randomUUID(),
    text_id: textId,
    position: 0,
    paragraph: s.paragraph,
    content: s.content,
    translation: null,
    reading: null,
    audio_path: null,
    image_path: null,
    emoji: null,
    start_s: null,
    end_s: null,
    words: null,
    audio_path_2: null,
    words_2: null,
    lesson: null,
    studied_at: null,
    ...extra,
  };
}

/**
 * Applies an edited text to its sentences. Untouched ones keep everything.
 * Reworded ones keep their id, picture and place in the video, but lose the
 * translation and voice that no longer match.
 */
export function reconcileSentences(textId: string, old: Sentence[], next: SplitSentence[]): Sentence[] {
  const n = old.length;
  const m = next.length;
  const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i][j] = old[i].content === next[j].content ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);

  const out: Sentence[] = [];
  let goneRun: Sentence[] = [];
  let newRun: SplitSentence[] = [];
  const settle = () => {
    // Same number of lines before and after: they were reworded one by one.
    const sameCount = goneRun.length === newRun.length;
    newRun.forEach((s, k) => {
      const was = goneRun[k];
      out.push(
        was
          ? {
              ...newSentence(textId, s),
              id: was.id,
              image_path: was.image_path,
              start_s: sameCount ? was.start_s : null,
              end_s: sameCount ? was.end_s : null,
            }
          : newSentence(textId, s),
      );
    });
    goneRun = [];
    newRun = [];
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && old[i].content === next[j].content) {
      settle();
      out.push({ ...old[i++], paragraph: next[j++].paragraph });
    } else if (j >= m || (i < n && lcs[i + 1][j] >= lcs[i][j + 1])) goneRun.push(old[i++]);
    else newRun.push(next[j++]);
  }
  settle();
  return out.map((s, position) => ({ ...s, position }));
}
