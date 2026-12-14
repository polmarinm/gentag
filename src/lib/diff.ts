/** Word-level diff between a reference text and what the learner produced. */

export type DiffToken = { word: string; status: "ok" | "missing" | "extra" };

const normalize = (w: string) =>
  w
    .toLocaleLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}']/gu, "");

export function tokenize(text: string): string[] {
  return text.split(/\s+/).filter((w) => normalize(w).length > 0);
}

/**
 * LCS-based diff. "missing" = in the reference but not said/typed,
 * "extra" = said/typed but not in the reference.
 */
export function wordDiff(reference: string, attempt: string): { tokens: DiffToken[]; accuracy: number } {
  const a = tokenize(reference);
  const b = tokenize(attempt);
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

  const matched = dp[0][0];
  // Penalize both missing and extra words, relative to the reference length.
  const extra = b.length - matched;
  const accuracy = a.length === 0 ? 0 : Math.max(0, (matched - extra * 0.5) / a.length);
  return { tokens, accuracy };
}

/** Splits text into sentences for dictation. */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?…。！？])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
