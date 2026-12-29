import type { SavedSettings } from "./settings";

/** Why someone is learning. */
export type Reason = "live" | "people" | "travel" | "work" | "culture" | "fun";

export type Profile = {
  id: string;
  display_name: string | null;
  base_language: string | null;
  target_language: string | null;
  is_owner: boolean;
  settings: SavedSettings;
  /** 0 = from zero, 5 = reads long stories. */
  level: number;
  /** The position the path goes on from: it moves as you skip or jump. */
  path_start: number;
  weekly_goal_minutes: number;
  /** The goals so far and the day each one began. Kept by the database; empty while it has never changed. */
  goal_history?: Record<string, number>;
  reason: Reason | null;
  /** Which data notice they answered. With no `consent_at`, they said no. */
  consent_version: string | null;
  consent_at: string | null;
  last_coach_checkin_at: string | null;
  /** The one they came with. It may include the key for the AI. */
  invite_code: string | null;
  created_at: string;
};

/** Subtitle line with its place in the recording, in seconds. */
export type Segment = { start: number; end: number; text: string };

/**
 * The unit of every text. It is read in `audio_path` and, if it comes from a clip
 * of yours, it is also the start_s–end_s stretch of the text's `media_path`.
 */
export type Sentence = {
  id: string;
  text_id: string;
  position: number;
  paragraph: number;
  content: string;
  translation: string | null;
  reading: string | null;
  audio_path: string | null;
  image_path: string | null;
  /** Stands in for the picture in the phrases of the catalog. */
  emoji: string | null;
  start_s: number | null;
  end_s: number | null;
  /** When each word sounds: in the clip, if it comes from one, or in its own recording. */
  words: { t: string; s: number; e: number; /** Whoever wrote it down had doubts. */ unsure?: true }[] | null;
  /** The same, read by another voice. */
  audio_path_2: string | null;
  words_2: Sentence["words"];
  /** The lesson it was given, in a long text of yours. Null: none yet, or the text is learned whole. */
  lesson: number | null;
  /** When it was first practised. */
  studied_at: string | null;
};

/** A text everyone is offered, in the order of the path. */
export type CatalogText = {
  id: string;
  title: string;
  /** Title by base language. */
  titles: Record<string, string>;
  level: number;
  /** Its place in the path. */
  position: number;
  cover_path: string | null;
  emoji: string | null;
  source: string;
  source_url: string | null;
  license: string;
  credits: { author?: string; illustrator?: string; translator?: string; translator_es?: string; changes?: string };
};

export type TextSource = "paste" | "photo" | "video" | "audio" | "writing" | "catalog";
export type TextStep = "listen" | "understand" | "build" | "produce" | "recite";

export type Steps = Partial<Record<TextStep, true>>;
/**
 * How far you are in a text. `whole`: with all of it. `lessons`: only in one of yours
 * too long for one sitting, the ones it is cut into; those still to come are empty.
 */
export type Progress = { whole: Steps; lessons: { n: number; steps: Steps }[] };

export type TextRow = {
  id: string;
  catalog_text_id: string | null;
  title: string;
  position: number;
  level: number | null;
  /** In the path or not (null). What is yours goes at the end, whatever the number. */
  path_position: number | null;
  /** The sentences joined; kept by save_text. */
  content: string;
  source_type: TextSource;
  media_path: string | null;
  notes: string | null;
  status: "new" | "studied" | "memorized";
  first_studied_at: string | null;
  memorized_at: string | null;
  created_at: string;
};

export type TextWithSentences = TextRow & { sentences: Sentence[] };

export type Item = {
  id: string;
  text_id: string | null;
  sentence_id: string | null;
  position: number;
  reading: string | null;
  target: string;
  meaning: string;
  context: string | null;
  kind: string | null;
  mnemonic: string | null;
  mnemonic_image_path: string | null;
  image_path: string | null;
  audio_path: string | null;
  audio_path_2: string | null;
  created_at: string;
};

export type CardRow = {
  id: string;
  item_id: string;
  direction: "recognition" | "production";
  due: string;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: string | null;
  suspended: boolean;
  created_at: string;
};

export type ReviewLog = {
  id: string;
  card_id: string;
  rating: number;
  state: number;
  stability: number | null;
  difficulty: number | null;
  scheduled_days: number | null;
  duration_ms: number | null;
  reviewed_at: string;
};

export type PracticeKind =
  | "review" | "text" | "listen" | "understand" | "build" | "dictation" | "speak" | "recite" | "writing";

export type Proposal = {
  key: string;
  value: unknown;
  reason: string;
  status: "pending" | "accepted" | "rejected";
};

export type CoachMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  kind: "chat" | "checkin";
  proposals: Proposal[] | null;
  created_at: string;
};
