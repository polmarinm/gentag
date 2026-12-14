export type MnemonicMode = "full" | "leeches" | "off";

export type Settings = {
  newCardsPerDay: number;
  mnemonicMode: MnemonicMode;
  imageStylePrompt: string;
  productionUnlockDays: number;
  coachEverySessions: number;
  coachEveryReviews: number;
  models: {
    chat: string;
    vision: string;
    image: string;
    tts: string;
    ttsVoice: string;
    stt: string;
  };
};

export const DEFAULT_SETTINGS: Settings = {
  newCardsPerDay: 15,
  mnemonicMode: "full",
  imageStylePrompt:
    "Simple, vivid, slightly exaggerated cartoon illustration, bold colors, plain background, no text or letters.",
  productionUnlockDays: 3,
  coachEverySessions: 10,
  coachEveryReviews: 200,
  models: {
    chat: "google/gemini-3.8-flash",
    vision: "google/gemini-3.8-flash",
    image: "google/gemini-3.1-flash-lite-image",
    tts: "elevenlabs/eleven-flash-v2.5",
    ttsVoice: "sarah",
    stt: "openai/whisper-1",
  },
};

export function resolveSettings(partial: Partial<Settings> | null | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(partial ?? {}),
    models: { ...DEFAULT_SETTINGS.models, ...(partial?.models ?? {}) },
  };
}

/**
 * Settings the coach is allowed to propose changes to, with validation.
 * Keys use dot notation for nested values (e.g. "models.image").
 */
export const COACH_EDITABLE: Record<string, { describe: string; validate: (v: unknown) => boolean }> = {
  newCardsPerDay: {
    describe: "integer 0–100, new cards introduced per day",
    validate: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100,
  },
  mnemonicMode: {
    describe: '"full" (mnemonic on every card), "leeches" (only cards failed 4+ times) or "off"',
    validate: (v) => v === "full" || v === "leeches" || v === "off",
  },
  imageStylePrompt: {
    describe: "style text appended to every image generation prompt",
    validate: (v) => typeof v === "string" && v.length > 0 && v.length < 600,
  },
  productionUnlockDays: {
    describe: "number 1–30: stability in days a recognition card needs before its production card appears",
    validate: (v) => typeof v === "number" && v >= 1 && v <= 30,
  },
  coachEverySessions: {
    describe: "integer 3–100, sessions between coach check-ins",
    validate: (v) => Number.isInteger(v) && (v as number) >= 3 && (v as number) <= 100,
  },
  coachEveryReviews: {
    describe: "integer 50–2000, reviews between coach check-ins",
    validate: (v) => Number.isInteger(v) && (v as number) >= 50 && (v as number) <= 2000,
  },
};

export function applySettingChange(current: Settings, key: string, value: unknown): Settings {
  const spec = COACH_EDITABLE[key];
  if (!spec || !spec.validate(value)) throw new Error(`Invalid change for ${key}`);
  return { ...current, [key]: value } as Settings;
}

export const LANGUAGES = [
  "English", "Spanish", "Catalan", "French", "German", "Italian", "Portuguese", "Dutch",
  "Norwegian", "Swedish", "Danish", "Finnish", "Icelandic", "Polish", "Czech", "Russian",
  "Ukrainian", "Greek", "Turkish", "Arabic", "Hebrew", "Persian", "Hindi", "Japanese",
  "Korean", "Mandarin Chinese", "Cantonese", "Vietnamese", "Thai", "Indonesian",
];

/** ISO-639-1 codes for Whisper's optional `language` hint. */
export const LANGUAGE_CODES: Record<string, string> = {
  English: "en", Spanish: "es", Catalan: "ca", French: "fr", German: "de", Italian: "it",
  Portuguese: "pt", Dutch: "nl", Norwegian: "no", Swedish: "sv", Danish: "da", Finnish: "fi",
  Icelandic: "is", Polish: "pl", Czech: "cs", Russian: "ru", Ukrainian: "uk", Greek: "el",
  Turkish: "tr", Arabic: "ar", Hebrew: "he", Persian: "fa", Hindi: "hi", Japanese: "ja",
  Korean: "ko", "Mandarin Chinese": "zh", Cantonese: "zh", Vietnamese: "vi", Thai: "th",
  Indonesian: "id",
};

export const RTL_LANGUAGES = new Set(["Arabic", "Hebrew", "Persian"]);
