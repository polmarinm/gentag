import type { Ear, Sounds } from "./ai";
import { closestDiff, normalize, tokenize, type DiffToken } from "./diff";
import { language } from "./languages";
import { likeness } from "./likeness";
import { asItSounds, hiragana } from "./reading";

/** Languages where the same sounds can be written in several ways. */
const MANY_WAYS = ["ja", "zh", "yue"];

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

/**
 * Nobody hears the spaces: "God dag" is "Goddag", and the other way round. This cuts
 * what was heard into the words of the text wherever the letters are the same.
 */
export function asSpaced(said: string, text: string, lang: string): string {
  if (language(lang).noSpaces) return said;
  const words = tokenize(text, lang).map(normalize);
  const known = new Set(words);
  /** Several words of the text that somebody could write as one. */
  const split = new Map<string, string>();
  for (let i = 0; i < words.length; i++)
    for (let n = 2; n <= 4 && i + n <= words.length; n++) split.set(words.slice(i, i + n).join(""), words.slice(i, i + n).join(" "));

  const heard = tokenize(said, lang);
  const out: string[] = [];
  for (let i = 0; i < heard.length; ) {
    const together = [4, 3, 2].find((n) => i + n <= heard.length && known.has(heard.slice(i, i + n).map(normalize).join("")));
    if (together) out.push(heard.slice(i, i + together).join(""));
    else out.push((!known.has(normalize(heard[i])) && split.get(normalize(heard[i]))) || heard[i]);
    i += together ?? 1;
  }
  return out.join(" ");
}

/**
 * Enough to go on; something of it was there; or it was something else. Letters count
 * besides words, because whoever listens writes "Hacker" for "hakker" and "Osos" for
 * "hos os". Measured with the Danish voices of the course: without this, one in four
 * short phrases said perfectly was not accepted; with it, one in a hundred, and
 * another phrase of the course passes twice in ten thousand.
 */
export function toneOf({ tokens, accuracy }: { tokens: DiffToken[]; accuracy: number }): "right" | "close" | "wrong" {
  const letters = (not: DiffToken["status"]) => tokens.filter((t) => t.status !== not).map((t) => normalize(t.word)).join("");
  const alike = likeness(letters("extra"), letters("missing"));
  if (accuracy >= 0.7 || alike >= 0.7) return "right";
  return accuracy > 0 || alike > 0.5 ? "close" : "wrong";
}

const digits = (s: string) => (s.match(/\d+/g) ?? []).join(" ");
const sound = (reading: string) => reading.normalize("NFC").toLowerCase().trim();

/** What was heard, in the characters of the text wherever both sound the same: 是 for 事. */
function byEar(text: Sounds, heard: Sounds): string {
  const here = new Map(text.map((b) => [sound(b.reading), b.text]));
  return heard.map((b) => here.get(sound(b.reading)) ?? b.text).join("");
}

/**
 * What was said against the text. If the letters don't match, what counts is the
 * sound: whoever says あか right is written down as 赤, and "tre" as 3. `ear` tells
 * how things sound, and is only asked when it can change something.
 */
export async function judgeSaid(
  said: string,
  sentences: { content: string; reading?: string | null }[],
  lang: string,
  ear: Ear,
): Promise<{ tokens: DiffToken[]; accuracy: number }> {
  const text = sentences.map((s) => s.content).join(" ");
  const read = sentences.map((s) => asItSounds(s.content, s.reading ?? null)).join(" ");
  const heard = asSpaced(await asWritten(said, text, lang), text, lang);
  const better = (a: ReturnType<typeof closestDiff>, b: typeof a) => (b.accuracy > a.accuracy ? b : a);
  let byLetters = closestDiff([text, read], heard, lang);
  // テレビ and てれび: the two alphabets of Japanese say the same.
  if (lang === "ja") byLetters = better(byLetters, closestDiff([hiragana(read)], hiragana(heard), lang));
  if (byLetters.accuracy === 1 || !heard) return byLetters;
  // Without a second opinion there is still the first one.
  if (!MANY_WAYS.includes(lang)) {
    if (digits(text) === digits(heard)) return byLetters;
    const spelt = await ear.inWords([text, heard]).catch(() => null);
    return spelt ? better(byLetters, closestDiff([spelt[0]], asSpaced(spelt[1], spelt[0], lang), lang)) : byLetters;
  }
  const [ours, theirs] = await ear.sounds([text, heard]).catch(() => [[], []] as Sounds[]);
  if (!ours?.length || !theirs?.length) return byLetters;
  const kana = (s: Sounds) => hiragana(s.map((b) => b.reading).join(""));
  const bySound = lang === "ja" ? closestDiff([read, kana(ours)], kana(theirs), lang) : closestDiff([text], byEar(ours, theirs), lang);
  return better(byLetters, bySound);
}
