/**
 * Whoever transcribes a voice chooses how to write it. This puts it in the
 * characters of the text, so that a different spelling isn't a mistake.
 */
export async function asWritten(said: string, text: string, lang: string): Promise<string> {
  if (lang !== "zh" && lang !== "yue") return said;
  const { HANT, HANS } = await import("./hans");
  const [hant, hans] = [[...HANT], [...HANS]];
  const simple = new Map(hant.map((c, i) => [c, hans[i]]));
  const plain = (c: string) => simple.get(c) ?? c;
  // The way this text writes each character, whichever of the two it is.
  const here = new Map([...text].map((c) => [plain(c), c]));
  return [...said].map((c) => here.get(plain(c)) ?? c).join("");
}
