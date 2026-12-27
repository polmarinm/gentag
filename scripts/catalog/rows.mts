/**
 * The letters of the lessons that teach to read. Given a lone letter, a voice makes
 * an exclamation of it: え comes out as "eh?" and は as "hai". Recited in a row, as
 * in class, each one sounds like what it is, and the row is cut by its silences.
 */
import { likeness } from "../../src/lib/likeness";
import { asItSounds, hiragana, romaji, sameInKorean } from "../../src/lib/reading";

/** Shorter silences are part of a letter, and shorter sounds are a click. In hundredths of a second. */
const SILENCE = 16;
const CLICK = 5;

/** Where each letter starts and ends, from how loud each hundredth of a second is. */
export function piecesOfRow(levels: number[]): [number, number][] {
  const quiet = Math.max(...levels) / 22;
  const out: [number, number][] = [];
  levels.forEach((l, i) => {
    if (l < quiet) return;
    const last = out.at(-1);
    if (last && i - last[1] <= SILENCE) last[1] = i;
    else out.push([i, i]);
  });
  return out.filter(([a, b]) => b - a >= CLICK).map(([a, b]) => [Math.max(0, a - 6), Math.min(levels.length, b + 14)]);
}

/** What whoever listens writes for a letter that is no word by itself. */
const WRITTEN_AS: Record<string, string[]> = { わ: ["は"], ん: ["うん", "んん"], お: ["を"] };

/** What a lesson's word sounds like, written so that it can be compared. Hangul is already how it sounds; its reading is for us. */
export const soundIn = (lang: string, text: string, reading: string | null | undefined) => (lang === "ko" ? text : asItSounds(text, reading));

/** The same for all the ways of writing one sound: さあ, サ and さっ. */
function plain(sound: string, lang: string): string {
  const letters = sound.normalize("NFC").toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}ー]/gu, "");
  if (lang === "ko") return sameInKorean(letters);
  if (lang !== "ja") return letters;
  return romaji(hiragana(letters).replace(/[っぁぃぅぇぉー]+$/, ""), true).replace(/ou/g, "o").replace(/ei/g, "e").replace(/([aeiou])\1+/g, "$1");
}

const SYLLABLES = ["zh", "yue"];
const toneless = (s: string) => s.normalize("NFD").replace(/[\u0300\u0301\u0304\u030c\d]/g, "");

/** From 0 to 1, how much what was heard sounds like what had to be said. A letter is right or it isn't. */
export function soundsLike(sound: string, heard: string, lang: string): number {
  const [a, b] = [plain(sound, lang), plain(heard, lang)];
  if (!b) return 0;
  if (a === b) return 1;
  const letter = hiragana(sound);
  if (lang === "ja" && WRITTEN_AS[letter]?.includes(hiragana(heard.replace(/[^\p{L}ー]/gu, "")))) return 1;
  // One syllable for another is another word: shān is not sān. In longer ones a tone may be written in other ways: bù and bu.
  if (SYLLABLES.includes(lang)) return a.length > 6 && toneless(a) === toneless(b) ? 0.8 : 0;
  return [...sound].length === 1 ? 0 : likeness(a, b);
}

/** How the sound is asked for and compared in each language. */
export const SYSTEM: Record<string, string> = { ja: "hiragana", ko: "Hangul", zh: "pinyin with tone marks", yue: "Jyutping with tone numbers" };
/** Already written as it sounds: nothing to ask. */
export const isSound = (heard: string, lang: string) =>
  lang === "ja" ? /^[\p{Script=Hiragana}\p{Script=Katakana}ー\p{P}\s]*$/u.test(heard) : lang === "ko" && /^[\p{Script=Hangul}\p{P}\s]*$/u.test(heard);
