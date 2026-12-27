/**
 * Languages, by ISO code. Profiles store the code; prompts use `english`. The
 * interface shows `native`: everyone recognises their own language in its own
 * words, with a flag from one of the places where it is spoken, only to find it
 * at a glance. `whisper` is the transcription hint when it differs. `reads` says,
 * where the letters are others, what help to read them is written like.
 */
export type Language = { code: string; english: string; native: string; flag: string; whisper?: string; rtl?: boolean; noSpaces?: boolean; reads?: string };

export const LANGUAGES: Language[] = [
  { code: "en", english: "English", native: "English", flag: "🇬🇧" },
  { code: "es", english: "Spanish", native: "Español", flag: "🇪🇸" },
  { code: "ca", english: "Catalan", native: "Català", flag: "🇦🇩" },
  { code: "fr", english: "French", native: "Français", flag: "🇫🇷" },
  { code: "de", english: "German", native: "Deutsch", flag: "🇩🇪" },
  { code: "it", english: "Italian", native: "Italiano", flag: "🇮🇹" },
  { code: "pt", english: "Portuguese", native: "Português", flag: "🇵🇹" },
  { code: "nl", english: "Dutch", native: "Nederlands", flag: "🇳🇱" },
  { code: "nb", english: "Norwegian", native: "Norsk", flag: "🇳🇴", whisper: "no" },
  { code: "sv", english: "Swedish", native: "Svenska", flag: "🇸🇪" },
  { code: "da", english: "Danish", native: "Dansk", flag: "🇩🇰" },
  { code: "fi", english: "Finnish", native: "Suomi", flag: "🇫🇮" },
  { code: "is", english: "Icelandic", native: "Íslenska", flag: "🇮🇸" },
  { code: "pl", english: "Polish", native: "Polski", flag: "🇵🇱" },
  { code: "cs", english: "Czech", native: "Čeština", flag: "🇨🇿" },
  { code: "ru", english: "Russian", native: "Русский", flag: "🇷🇺", reads: "a simple romanization, with an acute accent on the stressed vowel" },
  { code: "uk", english: "Ukrainian", native: "Українська", flag: "🇺🇦", reads: "a simple romanization, with an acute accent on the stressed vowel" },
  { code: "el", english: "Greek", native: "Ελληνικά", flag: "🇬🇷", reads: "a simple romanization, with an acute accent on the stressed vowel" },
  { code: "tr", english: "Turkish", native: "Türkçe", flag: "🇹🇷" },
  { code: "ar", english: "Arabic", native: "العربية", flag: "🇸🇦", rtl: true, reads: "a simple romanization with all the vowels" },
  { code: "he", english: "Hebrew", native: "עברית", flag: "🇮🇱", rtl: true, reads: "a simple romanization with all the vowels" },
  { code: "fa", english: "Persian", native: "فارسی", flag: "🇮🇷", rtl: true, reads: "a simple romanization with all the vowels" },
  { code: "hi", english: "Hindi", native: "हिन्दी", flag: "🇮🇳", reads: "a simple romanization" },
  { code: "ja", english: "Japanese", native: "日本語", flag: "🇯🇵", noSpaces: true, reads: "hiragana, exactly as it sounds in this sentence" },
  { code: "ko", english: "Korean", native: "한국어", flag: "🇰🇷", reads: "Revised Romanization, as the word sounds in this sentence" },
  { code: "zh", english: "Mandarin Chinese", native: "中文", flag: "🇨🇳", noSpaces: true, reads: "pinyin with tone marks, as the word sounds in this sentence" },
  { code: "yue", english: "Cantonese", native: "廣東話", flag: "🇭🇰", whisper: "zh", noSpaces: true, reads: "Jyutping with tone numbers" },
  { code: "vi", english: "Vietnamese", native: "Tiếng Việt", flag: "🇻🇳" },
  { code: "th", english: "Thai", native: "ไทย", flag: "🇹🇭", noSpaces: true, reads: "a simple romanization with tone marks" },
  { code: "id", english: "Indonesian", native: "Bahasa Indonesia", flag: "🇮🇩" },
];

const byCode = new Map(LANGUAGES.map((l) => [l.code, l]));

export function language(code: string | null | undefined): Language {
  return byCode.get(code ?? "") ?? { code: code ?? "", english: code ?? "", native: code ?? "", flag: "" };
}

/** Names for prompts plus codes for everything else. */
export type Langs = { base: string; target: string; baseCode: string; targetCode: string; targetNative: string; baseNative: string };

export function langsOf(baseCode: string | null, targetCode: string | null): Langs {
  return {
    base: language(baseCode ?? "en").english,
    target: language(targetCode).english,
    baseCode: baseCode ?? "en",
    targetCode: targetCode ?? "",
    targetNative: language(targetCode).native,
    baseNative: language(baseCode ?? "en").native,
  };
}

export const textDir = (code: string) => (language(code).rtl ? "rtl" : "ltr");
export const whisperCode = (code: string) => language(code).whisper ?? code;

/** The one this browser is in, if we know it. */
export function browserLanguage(): string {
  const wanted = typeof navigator === "undefined" ? [] : navigator.languages.map((l) => l.toLowerCase());
  for (const l of wanted) {
    const code = l.startsWith("no") || l.startsWith("nn") ? "nb" : l.startsWith("zh-hk") ? "yue" : l.split("-")[0];
    if (byCode.has(code)) return code;
  }
  return "en";
}
