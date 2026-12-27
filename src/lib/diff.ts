/**
 * Compares a text with what the learner said or wrote: word by word or, where
 * words are written together, letter by letter.
 */
import { language } from "./languages";
import { lettersOf } from "./words";

export type DiffToken = { word: string; status: "ok" | "missing" | "extra" };

export const normalize = (w: string) =>
  w
    .toLocaleLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}']/gu, "");

export function tokenize(text: string, lang = ""): string[] {
  if (language(lang).noSpaces) return lettersOf(text);
  return text.split(/\s+/).filter((w) => normalize(w).length > 0);
}

/**
 * LCS-based diff. "missing" = in the reference but not said/typed,
 * "extra" = said/typed but not in the reference.
 */
export function wordDiff(reference: string, attempt: string, lang = ""): { tokens: DiffToken[]; accuracy: number } {
  const a = tokenize(reference, lang);
  const b = tokenize(attempt, lang);
  const na = a.map(normalize);
  const nb = b.map(normalize);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = na[i] === nb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);

  const tokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (na[i] === nb[j]) {
      tokens.push({ word: a[i], status: "ok" });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ word: a[i++], status: "missing" });
    } else {
      tokens.push({ word: b[j++], status: "extra" });
    }
  }
  while (i < a.length) tokens.push({ word: a[i++], status: "missing" });
  while (j < b.length) tokens.push({ word: b[j++], status: "extra" });

  return { tokens, accuracy: accuracyOf(tokens) };
}

/** Against the text and against how it is read, and keeps the kinder one: writing 私 or わたし is saying the same. */
export function closestDiff(ways: string[], attempt: string, lang: string) {
  return [...new Set(ways)].map((way) => wordDiff(way, attempt, lang)).reduce((a, b) => (b.accuracy > a.accuracy ? b : a));
}

/** Penalizes both missing and extra words, relative to the length of the reference. */
export function accuracyOf(tokens: DiffToken[]): number {
  const count = (status: DiffToken["status"]) => tokens.filter((t) => t.status === status).length;
  const reference = count("ok") + count("missing");
  return reference ? Math.max(0, (count("ok") - count("extra") * 0.5) / reference) : 0;
}

/**
 * The learner says that word was right: whoever listened got it wrong. A word
 * heard in place of another goes away with it.
 */
export function accept(tokens: DiffToken[], i: number): DiffToken[] {
  if (tokens[i].status === "ok") return tokens;
  let from = i;
  while (from > 0 && tokens[from - 1].status !== "ok") from--;
  let to = i;
  while (to < tokens.length && tokens[to].status !== "ok") to++;
  const at = (status: DiffToken["status"]) => Array.from({ length: to - from }, (_, k) => from + k).filter((k) => tokens[k].status === status);
  const [missing, extra] = [at("missing"), at("extra")];
  const pair = (tokens[i].status === "missing" ? missing : extra).indexOf(i);
  return tokens.flatMap((t, k): DiffToken[] => (k === extra[pair] ? [] : k === missing[pair] ? [{ ...t, status: "ok" }] : [t]));
}
