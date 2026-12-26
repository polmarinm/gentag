/**
 * Languages, by ISO code. Profiles store the code; prompts use `english`. The
 * interface shows `native`: everyone recognises their own language in its own
 * words. `whisper` is the transcription hint when it differs.
 */
export type Language = { code: string; english: string; native: string; whisper?: string; rtl?: boolean; noSpaces?: boolean };

export const LANGUAGES: Language[] = [
  { code: "en", english: "English", native: "English" },
  { code: "es", english: "Spanish", native: "Español" },
  { code: "ca", english: "Catalan", native: "Català" },
  { code: "fr", english: "French", native: "Français" },
  { code: "de", english: "German", native: "Deutsch" },
  { code: "it", english: "Italian", native: "Italiano" },
  { code: "pt", english: "Portuguese", native: "Português" },
  { code: "nl", english: "Dutch", native: "Nederlands" },
  { code: "nb", english: "Norwegian", native: "Norsk", whisper: "no" },
  { code: "sv", english: "Swedish", native: "Svenska" },
  { code: "da", english: "Danish", native: "Dansk" },
  { code: "fi", english: "Finnish", native: "Suomi" },
  { code: "is", english: "Icelandic", native: "Íslenska" },
  { code: "pl", english: "Polish", native: "Polski" },
  { code: "cs", english: "Czech", native: "Čeština" },
  { code: "ru", english: "Russian", native: "Русский" },
  { code: "uk", english: "Ukrainian", native: "Українська" },
  { code: "el", english: "Greek", native: "Ελληνικά" },
  { code: "tr", english: "Turkish", native: "Türkçe" },
  { code: "ar", english: "Arabic", native: "العربية", rtl: true },
  { code: "he", english: "Hebrew", native: "עברית", rtl: true },
  { code: "fa", english: "Persian", native: "فارسی", rtl: true },
  { code: "hi", english: "Hindi", native: "हिन्दी" },
  { code: "ja", english: "Japanese", native: "日本語", noSpaces: true },
  { code: "ko", english: "Korean", native: "한국어" },
  { code: "zh", english: "Mandarin Chinese", native: "中文", noSpaces: true },
  { code: "yue", english: "Cantonese", native: "廣東話", whisper: "zh", noSpaces: true },
  { code: "vi", english: "Vietnamese", native: "Tiếng Việt" },
  { code: "th", english: "Thai", native: "ไทย", noSpaces: true },
  { code: "id", english: "Indonesian", native: "Bahasa Indonesia" },
];

const byCode = new Map(LANGUAGES.map((l) => [l.code, l]));

export function language(code: string | null | undefined): Language {
  return byCode.get(code ?? "") ?? { code: code ?? "", english: code ?? "", native: code ?? "" };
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
