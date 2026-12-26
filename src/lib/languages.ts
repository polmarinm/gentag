/**
 * Languages, by ISO code. Profiles store the code; prompts use `english`, the
 * interface uses `es`. `whisper` is the transcription hint when it differs.
 */
export type Language = { code: string; english: string; es: string; whisper?: string; rtl?: boolean; noSpaces?: boolean };

export const LANGUAGES: Language[] = [
  { code: "en", english: "English", es: "Inglés" },
  { code: "es", english: "Spanish", es: "Español" },
  { code: "ca", english: "Catalan", es: "Catalán" },
  { code: "fr", english: "French", es: "Francés" },
  { code: "de", english: "German", es: "Alemán" },
  { code: "it", english: "Italian", es: "Italiano" },
  { code: "pt", english: "Portuguese", es: "Portugués" },
  { code: "nl", english: "Dutch", es: "Neerlandés" },
  { code: "nb", english: "Norwegian", es: "Noruego", whisper: "no" },
  { code: "sv", english: "Swedish", es: "Sueco" },
  { code: "da", english: "Danish", es: "Danés" },
  { code: "fi", english: "Finnish", es: "Finés" },
  { code: "is", english: "Icelandic", es: "Islandés" },
  { code: "pl", english: "Polish", es: "Polaco" },
  { code: "cs", english: "Czech", es: "Checo" },
  { code: "ru", english: "Russian", es: "Ruso" },
  { code: "uk", english: "Ukrainian", es: "Ucraniano" },
  { code: "el", english: "Greek", es: "Griego" },
  { code: "tr", english: "Turkish", es: "Turco" },
  { code: "ar", english: "Arabic", es: "Árabe", rtl: true },
  { code: "he", english: "Hebrew", es: "Hebreo", rtl: true },
  { code: "fa", english: "Persian", es: "Persa", rtl: true },
  { code: "hi", english: "Hindi", es: "Hindi" },
  { code: "ja", english: "Japanese", es: "Japonés", noSpaces: true },
  { code: "ko", english: "Korean", es: "Coreano" },
  { code: "zh", english: "Mandarin Chinese", es: "Chino mandarín", noSpaces: true },
  { code: "yue", english: "Cantonese", es: "Cantonés", whisper: "zh", noSpaces: true },
  { code: "vi", english: "Vietnamese", es: "Vietnamita" },
  { code: "th", english: "Thai", es: "Tailandés", noSpaces: true },
  { code: "id", english: "Indonesian", es: "Indonesio" },
];

const byCode = new Map(LANGUAGES.map((l) => [l.code, l]));

export function language(code: string | null | undefined): Language {
  return byCode.get(code ?? "") ?? { code: code ?? "", english: code ?? "", es: code ?? "" };
}

/** Names for prompts plus codes for everything else. */
export type Langs = { base: string; target: string; baseCode: string; targetCode: string };

export function langsOf(baseCode: string | null, targetCode: string | null): Langs {
  return {
    base: language(baseCode ?? "es").english,
    target: language(targetCode).english,
    baseCode: baseCode ?? "es",
    targetCode: targetCode ?? "",
  };
}

export const textDir = (code: string) => (language(code).rtl ? "rtl" : "ltr");
export const whisperCode = (code: string) => language(code).whisper ?? code;
