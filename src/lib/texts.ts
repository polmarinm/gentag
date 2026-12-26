/** Loading, saving and voicing texts. */
import { translateSegments } from "./ai";
import type { Langs } from "./languages";
import { removeMedia, uploadMedia } from "./media";
import { textToSpeech } from "./openrouter";
import { joinSentences, newSentence, reconcileSentences, splitSentences } from "./sentences";
import type { Settings } from "./settings";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { Segment, Sentence, TextSource, TextStep, TextWithSentences } from "./types";

export async function loadText(id: string): Promise<TextWithSentences> {
  const row = must(
    await supabase.from("texts").select("*, sentences(*)").eq("id", id).order("position", { referencedTable: "sentences" }).single(),
  );
  return row as TextWithSentences;
}

async function save(text: Record<string, unknown>, sentences: Sentence[], lang: string) {
  must(
    await supabase.rpc("save_text", {
      p_text: { ...text, content: joinSentences(sentences, lang) },
      p_sentences: sentences,
    }),
  );
}

/** Saves a new text. Pass the same `id` when retrying: it is saved only once. */
export async function createText(
  t: {
    id: string;
    title: string;
    content: string;
    collectionId: string | null;
    source: TextSource;
    mediaPath?: string | null;
    segments?: Segment[] | null;
    studied?: boolean;
  },
  lang: string,
): Promise<TextWithSentences> {
  const split = splitSentences(t.content, lang);
  if (!split.length) throw new Error("Escribe o pega algo de texto.");
  // Recordings keep one sentence per subtitle line, so each knows when it sounds.
  const timed: Sentence[] = (t.segments ?? []).map((s, i) =>
    newSentence(t.id, { content: s.text.trim(), paragraph: i }, { start_s: s.start, end_s: s.end, position: i }),
  );
  const sentences = timed.length ? applyEditedLines(t.id, timed, t.content, lang) : split.map((s, i) => newSentence(t.id, s, { position: i }));
  await save(
    {
      id: t.id,
      title: t.title,
      collection_id: t.collectionId,
      source_type: t.source,
      media_path: t.mediaPath ?? null,
      ...(t.studied ? { status: "studied", first_studied_at: new Date().toISOString() } : {}),
    },
    sentences,
    lang,
  );
  return loadText(t.id);
}

/** Text with timed lines is edited line by line: one line, one subtitle. */
function applyEditedLines(textId: string, old: Sentence[], content: string, lang: string): Sentence[] {
  const timed = old.some((s) => s.start_s !== null);
  const next = timed
    ? content.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean).map((c, paragraph) => ({ content: c, paragraph }))
    : splitSentences(content, lang);
  return reconcileSentences(textId, old, next);
}

export async function editText(text: TextWithSentences, title: string, content: string, lang: string): Promise<TextWithSentences> {
  const sentences = applyEditedLines(text.id, text.sentences, content, lang);
  if (!title.trim()) throw new Error("Ponle un título.");
  if (!sentences.length) throw new Error("El texto no puede quedarse vacío.");
  await save({ id: text.id, title: title.trim(), source_type: text.source_type }, sentences, lang);
  const kept = new Set(sentences.map((s) => s.audio_path));
  await removeMedia(text.sentences.map((s) => s.audio_path).filter((p) => !kept.has(p)));
  return loadText(text.id);
}

/** What to show in the editor: one line per paragraph or subtitle. */
export const editableContent = (text: TextWithSentences, lang: string) => joinSentences(text.sentences, lang);

export const isRecording = (t: { source_type: TextSource }) => t.source_type === "video" || t.source_type === "audio";
/** Has its own voice, or a place in the recording. */
export const hasSound = (s: Sentence) => !!s.audio_path || s.start_s !== null;

/**
 * Gives a voice to the sentences that lack one, one by one, saving each as it
 * is ready: stopping half-way loses nothing and trying again only does the rest.
 */
export async function voiceSentences(
  userId: string,
  sentences: Sentence[],
  settings: Settings,
  onVoiced: (s: Sentence, done: number, total: number) => void = () => {},
): Promise<{ failed: number; error: unknown }> {
  const missing = sentences.filter((s) => !hasSound(s));
  let failed = 0;
  let error: unknown = null;
  let done = 0;
  for (const s of missing) {
    try {
      const mp3 = await textToSpeech(settings.models.tts, settings.models.ttsVoice, s.content);
      const audio_path = await uploadMedia(userId, "audio", mp3, "mp3");
      must(await supabase.from("sentences").update({ audio_path }).eq("id", s.id));
      onVoiced({ ...s, audio_path }, ++done, missing.length);
    } catch (e) {
      failed++;
      error = e;
      // The first one failing means a key or connection problem: the rest would too.
      if (!done) return { failed: missing.length, error };
    }
  }
  return { failed, error };
}

/** Translates the sentences that lack a translation and saves them. */
export async function translateSentences(sentences: Sentence[], settings: Settings, langs: Langs): Promise<Sentence[]> {
  const missing = sentences.filter((s) => !s.translation);
  if (!missing.length) return sentences;
  const out = await translateSegments(settings.models.chat, missing.map((s) => s.content), langs);
  if (out.length !== missing.length) throw new Error("La traducción ha llegado incompleta. Inténtalo otra vez.");
  const byId = new Map(missing.map((s, i) => [s.id, out[i]]));
  for (const [id, translation] of byId) must(await supabase.from("sentences").update({ translation }).eq("id", id));
  return sentences.map((s) => (byId.has(s.id) ? { ...s, translation: byId.get(s.id)! } : s));
}

/** Marks a step as done, connection or not. */
export function completeStep(textId: string, step: TextStep, score: number | null = null) {
  outbox().add({
    id: crypto.randomUUID(),
    type: "step",
    args: { p_text_id: textId, p_step: step, p_score: score, p_at: new Date().toISOString() },
  });
}
