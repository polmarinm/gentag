/**
 * Compares a text with what the learner wrote: word by word or, where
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
 * LCS-based diff. "missing" = in the reference but not written,
 * "extra" = written but not in the reference.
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

/** Penalizes both missing and extra words, relative to the length of the reference. */
export function accuracyOf(tokens: DiffToken[]): number {
  const count = (status: DiffToken["status"]) => tokens.filter((t) => t.status === status).length;
  const reference = count("ok") + count("missing");
  return reference ? Math.max(0, (count("ok") - count("extra") * 0.5) / reference) : 0;
}
