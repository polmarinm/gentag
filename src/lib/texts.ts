/** Loading, saving and voicing texts. */
import { translateSegments } from "./ai";
import { cardsDraft, suggestCards } from "./cards";
import { leaveDraft } from "./drafts";
import { tr } from "./i18n";
import type { Langs } from "./languages";
import { removeMedia } from "./media";
import { joinSentences, newSentence, reconcileSentences, splitSentences } from "./sentences";
import type { Settings } from "./settings";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { Segment, Sentence, TextSource, TextStep, TextWithSentences } from "./types";
import { eachOf, record, type Recorded } from "./voicing";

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
    source: TextSource;
    mediaPath?: string | null;
    segments?: Segment[] | null;
    studied?: boolean;
  },
  lang: string,
): Promise<TextWithSentences> {
  const split = splitSentences(t.content, lang);
  if (!split.length) throw new Error(tr("err.emptyText"));
  // Recordings keep one sentence per subtitle line, so each knows when it sounds.
  const timed: Sentence[] = (t.segments ?? []).map((s, i) =>
    newSentence(t.id, { content: s.text.trim(), paragraph: i }, { start_s: s.start, end_s: s.end, position: i }),
  );
  const sentences = timed.length ? applyEditedLines(t.id, timed, t.content, lang) : split.map((s, i) => newSentence(t.id, s, { position: i }));
  await save(
    {
      id: t.id,
      title: t.title,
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
  if (!title.trim()) throw new Error(tr("err.title"));
  if (!sentences.length) throw new Error(tr("err.emptyText"));
  await save({ id: text.id, title: title.trim(), source_type: text.source_type }, sentences, lang);
  const recordings = (list: Sentence[]) => list.flatMap((s) => [s.audio_path, s.audio_path_2]);
  const kept = new Set(recordings(sentences));
  await removeMedia(recordings(text.sentences).filter((p) => !kept.has(p)));
  return loadText(text.id);
}

/** What to show in the editor: one line per paragraph or subtitle. */
export const editableContent = (text: TextWithSentences, lang: string) => joinSentences(text.sentences, lang);

export const isRecording = (t: { source_type: TextSource }) => t.source_type === "video" || t.source_type === "audio";
/** Has its own voice, or a place in the recording. */
export const hasSound = (s: Sentence) => !!s.audio_path || s.start_s !== null;

const AT_ONCE = 4;
/** Sentences being recorded right now: two screens asking for the same one pay for it once. */
const recording = new Map<string, Promise<Recorded>>();

function voiceSentence(userId: string, s: Sentence, settings: Settings, lang: string): Promise<Recorded> {
  const already = recording.get(s.id);
  if (already) return already;
  const job = (async () => {
    const recorded = await record(userId, s.content, settings, lang);
    must(await supabase.from("sentences").update(recorded).eq("id", s.id));
    return recorded;
  })().finally(() => recording.delete(s.id));
  recording.set(s.id, job);
  return job;
}

/**
 * Gives a voice to the sentences that lack one, saving each as it is ready:
 * stopping half-way loses nothing and trying again only does the rest.
 */
export async function voiceSentences(
  userId: string,
  sentences: Sentence[],
  settings: Settings,
  lang: string,
  onVoiced: (s: Sentence, done: number, total: number) => void = () => {},
): Promise<{ failed: number; error: unknown }> {
  const missing = sentences.filter((s) => !hasSound(s));
  let failed = 0;
  let error: unknown = null;
  let done = 0;
  await eachOf(missing, AT_ONCE, async (s) => {
    // If none of the first ones works, it is the key or the connection: the rest would fail too.
    if (failed >= AT_ONCE && !done) return void failed++;
    try {
      const recorded = await voiceSentence(userId, s, settings, lang);
      onVoiced({ ...s, ...recorded }, ++done, missing.length);
    } catch (e) {
      failed++;
      error = e;
    }
  });
  return { failed, error };
}

/**
 * What a new text of yours needs to be studied like one of Gentag's: what it
 * means and some cards to choose from. Its voices, which take longer, are
 * recorded once it is open. What fails can be tried again later.
 */
export async function prepareText(text: TextWithSentences, settings: Settings, langs: Langs) {
  await Promise.allSettled([
    translateSentences(text.sentences, settings, langs),
    suggestCards(text, settings, langs).then((cards) => leaveDraft(cardsDraft(text.id), cards)),
  ]);
}

/** Translates the sentences that lack a translation and saves them. */
export async function translateSentences(sentences: Sentence[], settings: Settings, langs: Langs): Promise<Sentence[]> {
  const missing = sentences.filter((s) => !s.translation);
  if (!missing.length) return sentences;
  const out = await translateSegments(settings.models.chat, missing.map((s) => s.content), langs);
  if (out.length !== missing.length || out.some((x) => !x.translation)) throw new Error(tr("err.translation"));
  // A picture says it faster than words: until there is one, an emoji will do.
  const byId = new Map(missing.map((s, i) => [s.id, { translation: out[i].translation, emoji: s.emoji ?? (s.image_path ? null : out[i].emoji), reading: s.reading ?? out[i].reading }]));
  await eachOf([...byId], 6, async ([id, fields]) => {
    must(await supabase.from("sentences").update(fields).eq("id", id));
  });
  return sentences.map((s) => ({ ...s, ...byId.get(s.id) }));
}

/** By heart means by heart: with less than this it is worth another go. */
const BY_HEART = 0.9;
export const isComplete = (step: TextStep, score: number) => step !== "recite" || score >= BY_HEART;

/** Marks a step as done, connection or not. */
export function completeStep(textId: string, step: TextStep, score: number | null = null) {
  outbox().add({
    id: crypto.randomUUID(),
    type: "step",
    args: { p_text_id: textId, p_step: step, p_score: score, p_at: new Date().toISOString() },
  });
}
