/**
 * How to read what is written in another script: "{私|わたし}は{学生|がくせい}です".
 * What is outside the braces reads as it is written. Japanese kana is turned
 * into our letters here; everything else comes with the text.
 */
import { language } from "./languages";
import { bitsOf, type Bit } from "./words";

export type Aid = "latin" | "kana" | "off";
/** The help each language can give. The first is the one for whoever is starting. */
export const aidsOf = (lang: string): Aid[] => (lang === "ja" ? ["latin", "kana", "off"] : language(lang).reads ? ["latin", "off"] : ["off"]);

type Piece = { text: string; over: string | null };

/** The pieces, or a single one without help when the reading belongs to another text. */
function piecesOf(content: string, reading: string | null | undefined): Piece[] {
  const plain = [{ text: content, over: null }];
  if (!reading) return plain;
  const pieces = [...reading.matchAll(/\{([^{|}]+)\|([^{|}]+)\}|[^{|}]+/g)].map(([all, text, over]): Piece => (text ? { text, over } : { text: all, over: null }));
  return pieces.map((p) => p.text).join("") === content ? pieces : plain;
}

/**
 * Puts together a reading from words and how each is read, in order. Words that
 * aren't in the text are skipped: a missing help is better than a wrong one.
 */
export function makeReading(content: string, words: { text: string; reading: string }[]): string | null {
  if (/[{|}]/.test(content)) return null;
  let at = 0;
  let out = "";
  for (const w of words) {
    const text = w.text.trim();
    const over = w.reading.replace(/[{|}]/g, "").trim();
    const from = text ? content.indexOf(text, at) : -1;
    // A word of kana reads as it is written, but knowing it is one word helps.
    if (from < 0 || !over || (over === text && !/^[ぁ-ヿ]{2,}$/.test(text))) continue;
    out += `${content.slice(at, from)}{${text}|${over}}`;
    at = from + text.length;
  }
  return out ? out + content.slice(at) : null;
}

/** The reading of a stretch of the text: a card out of its sentence. */
export function cutReading(content: string, reading: string | null | undefined, part: string): string | null {
  const from = content.toLocaleLowerCase().indexOf(part.toLocaleLowerCase());
  if (!reading || from < 0) return null;
  const inside = within(piecesOf(content, reading), from, from + part.length);
  if (!inside?.some((p) => p.over)) return null;
  return inside.map((p) => (p.over ? `{${p.text}|${p.over}}` : p.text)).join("");
}

/** The pieces between two places, or nothing if one of them would be cut in half. */
function within(pieces: Piece[], from: number, to: number): Piece[] | null {
  const out: Piece[] = [];
  let at = 0;
  for (const p of pieces) {
    const [start, end] = [Math.max(from, at), Math.min(to, at + p.text.length)];
    if (start < end) {
      const whole = end - start === p.text.length;
      if (!whole && p.over) return null;
      out.push(whole ? p : { text: p.text.slice(start - at, end - at), over: null });
    }
    at += p.text.length;
  }
  return out;
}

const sounds = (pieces: Piece[]) => pieces.map((p) => p.over ?? p.text).join("");
/** The whole text as it sounds: "わたしはがくせいです". */
export const asItSounds = (content: string, reading: string | null | undefined) => sounds(piecesOf(content, reading));

/** The text cut into words. Where whoever wrote the reading sees one and the phone sees two, it is one. */
export function wordsWith(content: string, reading: string | null | undefined, lang: string): Bit[] {
  const inside = new Set<number>();
  let at = 0;
  for (const p of piecesOf(content, reading)) {
    if (p.over) for (let i = at + 1; i < at + p.text.length; i++) inside.add(i);
    at += p.text.length;
  }
  const out: Bit[] = [];
  at = 0;
  for (const bit of bitsOf(content, lang)) {
    const last = out.at(-1);
    if (last && inside.has(at)) Object.assign(last, { text: last.text + bit.text, word: true });
    else out.push({ ...bit });
    at += bit.text.length;
  }
  return out;
}

type Written = { content: string; reading?: string | null };
export const wordsIn = ({ content, reading }: Written, lang: string) => wordsWith(content, reading, lang).flatMap((b) => (b.word ? [b.text] : []));

export type Helped = Bit & { over: string | null; from: number; to: number };
/** The text cut into words, with where each one is and what goes over it. */
export function withHelp(content: string, reading: string | null | undefined, lang: string, aid: Aid): Helped[] {
  const pieces = piecesOf(content, reading);
  let at = 0;
  const bits = wordsWith(content, reading, lang);
  return bits.map((bit) => {
    const from = at;
    const to = (at += bit.text.length);
    const own = bit.word && aid !== "off" ? within(pieces, from, to) : null;
    return { ...bit, from, to, over: own && helpFor(own, lang, aid, bits.length === 1) };
  });
}

function helpFor(own: Piece[], lang: string, aid: Aid, alone: boolean): string | null {
  const text = own.map((p) => p.text).join("");
  const sound = bare(sounds(own));
  if (aid === "kana") return HAN.test(text) && own.some((p) => p.over) ? sound : null;
  // Han without its reading would leave a hole in the middle.
  const latin = lang === "ja" ? (HAN.test(sound) ? "" : romaji(sound, alone)) : own.some((p) => p.over) ? sound : "";
  return latin && latin !== bare(text) ? latin : null;
}

/** The help of each word of a text, to show it wherever the word goes on its own. */
export function helpByWord(sentences: Written[], lang: string, aid: Aid): Map<string, string> {
  return new Map(sentences.flatMap((s) => withHelp(s.content, s.reading, lang, aid).flatMap((b): [string, string][] => (b.over ? [[bare(b.text), b.over]] : []))));
}

const HAN = /\p{Script=Han}/u;
/** Without the punctuation around it. */
export const bare = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, "");

/** Katakana as hiragana: they sound the same. */
export const hiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const ROWS: [string, string][] = [
  ["あいうえお", "a i u e o"], ["かきくけこ", "ka ki ku ke ko"], ["さしすせそ", "sa shi su se so"], ["たちつてと", "ta chi tsu te to"],
  ["なにぬねの", "na ni nu ne no"], ["はひふへほ", "ha hi fu he ho"], ["まみむめも", "ma mi mu me mo"], ["やゆよ", "ya yu yo"],
  ["らりるれろ", "ra ri ru re ro"], ["わゐゑをん", "wa i e o n"], ["がぎぐげご", "ga gi gu ge go"], ["ざじずぜぞ", "za ji zu ze zo"],
  ["だぢづでど", "da ji zu de do"], ["ばびぶべぼ", "ba bi bu be bo"], ["ぱぴぷぺぽ", "pa pi pu pe po"], ["ぁぃぅぇぉ", "a i u e o"], ["ゔ", "vu"],
];
const KANA = new Map(ROWS.flatMap(([kana, latin]) => latin.split(" ").map((l, i): [string, string] => [kana[i], l])));
/** Said one way and written another. */
const PARTICLES: Record<string, string> = { は: "wa", へ: "e", を: "o" };
const SMALL: Record<string, string> = { ゃ: "a", ゅ: "u", ょ: "o" };

/** A word of kana in our letters: がっこう → gakkou, しゃしん → shashin. `alone`: は is the letter "ha", not the particle "wa". */
export function romaji(word: string, alone = false): string {
  const kana = hiragana(word);
  if (PARTICLES[kana]) return alone ? KANA.get(kana)! : PARTICLES[kana];
  const said = kana.replace(/(?<=こんにち|こんばん|^で|^に|^と)は$/, "わ");
  let out = "";
  let double = false;
  for (const c of said) {
    if (c === "っ") double = true;
    else if (c === "ー") out += out.match(/[aeiou]$/)?.[0] ?? "";
    else if (SMALL[c]) out = out.replace(/i$/, "") + (/(sh|ch|j)i$/.test(out) ? "" : "y") + SMALL[c];
    else if (/[ぁぃぅぇぉ]/.test(c) && /[aeiou]$/.test(out)) out = out.slice(0, -1) + KANA.get(c);
    else {
      const l = KANA.get(c) ?? c;
      out += double && /^[a-z]/.test(l) ? (l.startsWith("ch") ? "t" : l[0]) + l : l;
      double = false;
    }
  }
  return out;
}

const LEADS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const VOWELS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
const TAILS = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ";
/** What a Korean block is made of: 한 → ㅎ ㅏ ㄴ. Nothing for anything else. */
export function blockOf(letter: string): string[] {
  const n = letter.charCodeAt(0) - 0xac00;
  if (letter.length !== 1 || n < 0 || n > 11171) return [];
  return [LEADS[Math.floor(n / 588)], VOWELS[Math.floor((n % 588) / 28)], TAILS[n % 28]].filter((x) => x !== " ");
}

/** Vowels nobody tells apart any more (애 and 에; 왜, 외 and 웨), and the final consonants that close the same way (옷, 옫). */
export const sameInKorean = (hangul: string) =>
  hangul
    .normalize("NFD")
    .replace(/\u1162/g, "\u1166")
    .replace(/[\u116b\u116c]/g, "\u1170")
    .replace(/[\u11ba\u11bb\u11bd\u11be\u11c0\u11c2]/g, "\u11ae")
    .replace(/[\u11a9\u11bf]/g, "\u11a8")
    .replace(/\u11c1/g, "\u11b8")
    .normalize("NFC");

/** A letter said alone, when whoever listens takes it for a word or for one of our letters or numbers. */
const TAKEN_FOR: Record<string, Record<string, string[]>> = {
  ja: {
    わ: ["は"], ん: ["うん", "んん"], え: ["a"], び: ["b"], し: ["c", "4"], い: ["e"], じ: ["g"], け: ["k"], お: ["o"],
    ぴ: ["p"], ゆ: ["u"], に: ["2"], ご: ["5"], く: ["9"], きゅ: ["q", "9"], じゅ: ["10"],
  },
  ko: { 에: ["a"], 이: ["e"], 오: ["o", "5"], 유: ["u"], 사: ["4"] },
};
const onlyLetters = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}ー]/gu, "");

/** Kana by its sound: ぞう and ゾー are the same, and so are づ and ず. */
export const soundOfKana = (s: string) => romaji(onlyLetters(s), true).replace(/ou/g, "oo").replace(/ei/g, "ee");

/**
 * Whether what was heard is that one letter. Alone it gets drawn out (さあ), cut
 * short (へっ) or repeated, and none of that makes it another one.
 */
export function isLetter(letter: string, heard: string, lang: string): boolean {
  if (lang === "ko") {
    const [a, b] = [letter, heard].map((s) => sameInKorean(onlyLetters(s)));
    if ([...a].length !== 1 || !blockOf(a).length) return false;
    return a === b.normalize("NFD").replace(/([\u1161-\u1175])(\u110b\1)+/g, "$1").normalize("NFC") || !!TAKEN_FOR.ko[a]?.includes(b);
  }
  const [a, b] = [letter, heard].map((s) => hiragana(onlyLetters(s)));
  if (lang !== "ja" || !/^[ぁ-ゖ][ゃゅょ]?$/.test(a)) return false;
  const once = b.replace(/^(.[ゃゅょ]?)\1+$/, "$1").replace(/[っぁぃぅぇぉー]+$/, "");
  const short = (s: string) => soundOfKana(s).replace(/([aeiou])\1+$/, "$1");
  return short(a) === short(once) || !!TAKEN_FOR.ja[a]?.includes(b);
}
