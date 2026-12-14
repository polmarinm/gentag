import type { Settings } from "./settings";

export type Profile = {
  id: string;
  display_name: string | null;
  base_language: string | null;
  target_language: string | null;
  is_owner: boolean;
  settings: Partial<Settings>;
  last_coach_checkin_at: string | null;
  created_at: string;
};

export type Collection = {
  id: string;
  title: string;
  description: string | null;
  kind: "normal" | "writing";
  position: number;
  created_at: string;
};

export type Segment = { start: number; end: number; text: string };

export type TextRow = {
  id: string;
  collection_id: string;
  title: string;
  position: number;
  content: string;
  source_type: "paste" | "photo" | "video" | "writing";
  media_path: string | null;
  audio_path: string | null;
  segments: Segment[] | null;
  translation: string | null;
  segment_translations: string[] | null;
  notes: string | null;
  status: "new" | "studied" | "memorized";
  first_studied_at: string | null;
  memorized_at: string | null;
  created_at: string;
};

export type Item = {
  id: string;
  text_id: string | null;
  target: string;
  meaning: string;
  context: string | null;
  kind: string | null;
  mnemonic: string | null;
  mnemonic_image_path: string | null;
  image_path: string | null;
  audio_path: string | null;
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

export type StudySession = {
  id: string;
  kind: "review" | "text" | "writing" | "recite";
  text_id: string | null;
  started_at: string;
  ended_at: string | null;
  stats: Record<string, unknown>;
};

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
