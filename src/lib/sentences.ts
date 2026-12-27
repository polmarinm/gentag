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
 * Who transcribes a recording puts several sentences in one piece. This gives
 * each its own time: by when its words sound or, without them, by its length.
 */
export function splitSegments(segments: Segment[], words: { start: number; end: number; word: string }[], lang: string): Segment[] {
  return segments.flatMap((seg) => {
    const parts = splitSentences(seg.text, lang);
    if (parts.length < 2) return seg.text.trim() ? [{ ...seg, text: seg.text.trim() }] : [];
    const inside = words.filter((w) => w.start >= seg.start - 0.05 && w.end <= seg.end + 0.05);
    const total = letters(seg.text);
    const timed = inside.reduce((n, w) => n + letters(w.word), 0) === total;
    /** When the letter number `n` starts to sound. */
    const at = (n: number) => {
      if (!timed) return seg.start + ((seg.end - seg.start) * n) / total;
      let seen = 0;
      for (const w of inside) {
        if (seen >= n) return w.start;
        seen += letters(w.word);
      }
      return seg.end;
    };
    let from = 0;
    return parts.map((p, i) => {
      const start = i ? at(from) : seg.start;
      from += letters(p.content);
      return { start, end: i < parts.length - 1 ? at(from) : seg.end, text: p.content };
    });
  });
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
