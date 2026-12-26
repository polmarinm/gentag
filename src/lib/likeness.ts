/** Edit distances between every beginning of a and every beginning of b. */
export function distances(a: string, b: string): number[][] {
  const d = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    d[i] = [i];
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d;
}

/** 1 when both are the same, 0 when nothing coincides. */
export function likeness(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  return Math.round((1 - distances(a, b)[a.length][b.length] / Math.max(a.length, b.length)) * 100) / 100;
}
