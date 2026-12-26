import type { UiLanguage } from "./i18n";

export type MnemonicMode = "full" | "leeches" | "off";

export type Settings = {
  uiLanguage: UiLanguage;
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

/** Microsoft's voices are made for one language each; Grant exists in most of ours. */
const MAI = "microsoft/mai-voice-2.1-flash";
const MAI_VOICES: Record<string, string> = {
  cs: "cs-CZ-Grant", da: "da-DK-Grant", de: "de-DE-Grant", en: "en-US-Grant", es: "es-ES-Marta", fi: "fi-FI-Grant",
  fr: "fr-FR-Grant", hi: "hi-IN-Grant", id: "id-ID-Grant", it: "it-IT-Grant", ko: "ko-KR-Grant", nb: "nb-NO-Grant",
  nl: "nl-NL-Grant", pl: "pl-PL-Grant", pt: "pt-PT-Grant", ru: "ru-RU-Grant", sv: "sv-SE-Grant", th: "th-TH-Grant",
  tr: "tr-TR-Grant", vi: "vi-VN-Grant", zh: "zh-CN-Grant",
};

/** The voice of a language. The ones Microsoft lacks (Japanese, Greek…) use one that speaks them all. */
export function defaultVoice(lang: string): Pick<Settings["models"], "tts" | "ttsVoice"> {
  const voice = MAI_VOICES[lang];
  return voice ? { tts: MAI, ttsVoice: `${voice}:MAI-Voice-2.1-Flash` } : { tts: "elevenlabs/eleven-v4-turbo", ttsVoice: "sarah" };
}

/** Chosen by comparing prices and results in Danish: see docs/MODELS.md. */
const DEFAULT_SETTINGS: Omit<Settings, "models" | "newCardsPerDay"> & { models: Omit<Settings["models"], "tts" | "ttsVoice"> } = {
  uiLanguage: "en",
  mnemonicMode: "leeches",
  imageStylePrompt:
    "Simple, vivid, slightly exaggerated cartoon illustration, bold colors, plain background, no text or letters.",
  productionUnlockDays: 3,
  coachEverySessions: 10,
  coachEveryReviews: 200,
  models: {
    chat: "openai/gpt-6-luna",
    vision: "openai/gpt-6-luna",
    image: "meta/muse-image-2",
    stt: "openai/whisper-large-v3",
  },
};

/** What a learner has changed; it is all their profile stores. */
export type SavedSettings = Partial<Omit<Settings, "models">> & { models?: Partial<Settings["models"]> };

export type Learner = { settings: SavedSettings | null; target_language: string | null; weekly_goal_minutes: number };

/**
 * New cards a day that fit the weekly goal: one costs about eight reviews in its
 * first weeks, and reviewing should leave more than half of the time for texts.
 */
export const newCardsFor = (weeklyMinutes: number) => Math.min(20, Math.max(3, Math.round(weeklyMinutes / 18)));

export function resolveSettings({ settings: saved, target_language, weekly_goal_minutes }: Learner): Settings {
  return {
    ...DEFAULT_SETTINGS,
    newCardsPerDay: newCardsFor(weekly_goal_minutes),
    ...(saved ?? {}),
    models: { ...DEFAULT_SETTINGS.models, ...defaultVoice(target_language ?? ""), ...(saved?.models ?? {}) },
  };
}

/** Leaves out what nobody touched, so that a better default reaches everyone. */
export function settingsToSave(s: Settings, learner: Learner): SavedSettings {
  const defaults = resolveSettings({ ...learner, settings: null });
  const changed = <O extends object>(mine: O, theirs: O) =>
    Object.fromEntries(Object.entries(mine).filter(([k, v]) => k !== "models" && v !== theirs[k as keyof O]));
  const models = changed(s.models, defaults.models);
  return { ...changed(s, defaults), ...(Object.keys(models).length && { models }) };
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
