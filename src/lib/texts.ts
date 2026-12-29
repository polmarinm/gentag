/** Loading, saving and voicing texts. */
import { translateSegments } from "./ai";
import { cache, keys, patchSentence, patchStep, patchText, recent, stale } from "./cache";
import { tr } from "./i18n";
import type { Langs } from "./languages";
import { removeMedia } from "./media";
import { DONE_OF_YOURS, progressOf, type Done } from "./path";
import { joinSentences, newSentence, reconcileSentences, splitSentences } from "./sentences";
import type { Settings } from "./settings";
import { easiest, wordSet } from "./split";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { Sentence, TextSource, TextStep, TextWithSentences } from "./types";
import { eachOf, record, type Recorded } from "./voicing";

export async function loadText(id: string): Promise<TextWithSentences> {
  const row = must(
    await supabase.from("texts").select("*, sentences(*)").eq("id", id).order("position", { referencedTable: "sentences" }).single(),
  );
  return row as TextWithSentences;
}

export const textQuery = (id: string) => ({ queryKey: keys.text(id), queryFn: () => loadText(id) });
/** Just saved: what everyone sees is what the database has. */
const again = async (id: string) => {
  const text = await loadText(id);
  cache.setQueryData(keys.text(id), text);
  return text;
};

export const stepsQuery = (id: string) => ({
  queryKey: keys.steps(id),
  queryFn: async () => {
    const done = must(await supabase.from("texts").select(`catalog_text_id, ${DONE_OF_YOURS}`).eq("id", id).maybeSingle()) as (Required<Done> & { catalog_text_id: string | null }) | null;
    // Gentag's own are always learned whole.
    return progressOf(id, { text_steps: done?.text_steps ?? [], pieces: done?.catalog_text_id ? [] : done?.pieces });
  },
});

/** The sentences of a lesson, as places in the text. */
export const inLesson = ({ sentences }: Pick<TextWithSentences, "sentences">, lesson: number) => sentences.flatMap((s, i) => (s.lesson === lesson ? [i] : []));

/** The text with that lesson made. It is made the first time it is needed, from what you know by then, and stays as it is. */
export async function openLesson(text: TextWithSentences, lesson: number, lang: string): Promise<TextWithSentences> {
  if (inLesson(text, lesson).length) return text;
  // Got ready while you were looking at the path, or asked for now: only once.
  const ids = await recent({ queryKey: ["lesson", text.id, lesson], meta: { passing: true }, queryFn: () => makeLesson(text.id, lesson, lang) }, Infinity);
  const now = cache.getQueryData<TextWithSentences>(keys.text(text.id)) ?? text;
  return { ...now, sentences: now.sentences.map((s) => (ids.includes(s.id) ? { ...s, lesson } : s)) };
}

async function makeLesson(textId: string, lesson: number, lang: string): Promise<string[]> {
  // Another device may have made it already.
  const [text, met] = await Promise.all([loadText(textId), supabase.rpc("words_met").then((r) => must(r) as string)]);
  const already = inLesson(text, lesson).map((i) => text.sentences[i].id);
  if (already.length) return already;
  const ids = easiest(text.sentences, wordSet(met, lang), lang);
  must(await supabase.from("sentences").update({ lesson }).in("id", ids).is("lesson", null));
  patchText(textId, (t) => ({ ...t, sentences: t.sentences.map((s) => (ids.includes(s.id) ? { ...s, lesson } : s)) }));
  return ids;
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
    /** The lines of a clip, each with its time: they are kept as they come. */
    lines?: Sentence[];
    studied?: boolean;
  },
  lang: string,
): Promise<TextWithSentences> {
  const sentences = t.lines ?? splitSentences(t.content, lang).map((x, i) => newSentence(t.id, x, { position: i }));
  if (!sentences.length) throw new Error(tr("err.emptyText"));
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
  stale(keys.own);
  return again(t.id);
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
  return saveSentences(text, title, applyEditedLines(text.id, text.sentences, content, lang), lang);
}

async function saveSentences(text: TextWithSentences, title: string, sentences: Sentence[], lang: string): Promise<TextWithSentences> {
  if (!title.trim()) throw new Error(tr("err.title"));
  if (!sentences.length) throw new Error(tr("err.emptyText"));
  await save({ id: text.id, title: title.trim(), source_type: text.source_type }, sentences, lang);
  const recordings = (list: Sentence[]) => list.flatMap((s) => [s.audio_path, s.audio_path_2, s.image_path]);
  const kept = new Set(recordings(sentences));
  const gone = recordings(text.sentences).filter((p) => !kept.has(p));
  // Written again as it was, it will need a new voice.
  for (const [key, job] of recording) void job.then((r) => gone.includes(r.audio_path) && recording.delete(key), () => {});
  await removeMedia(gone);
  return again(text.id);
}

/** One line written again, or without it if nothing is left. What was said about the old one no longer holds. `translation`: what you say it means now. */
export function withLine(sentences: Sentence[], id: string, content: string, translation: string | null = null): Sentence[] {
  const now = content.replace(/\s+/g, " ").trim();
  return sentences
    .flatMap((s): Sentence[] => (s.id !== id ? [s] : now ? [{ ...s, content: now, translation, reading: null, audio_path: null, audio_path_2: null, words: null, words_2: null }] : []))
    .map((s, position) => ({ ...s, position }));
}

/** Corrects one line, or takes it out if there is nothing left of it. What was said about the old one no longer holds. */
export async function editLine(text: TextWithSentences, id: string, content: string, lang: string, translation: string | null = null): Promise<TextWithSentences> {
  // Voices may have arrived since it was loaded: what counts is what the database has.
  const latest = await loadText(text.id);
  return saveSentences(latest, latest.title, withLine(latest.sentences, id, content, translation), lang);
}

/** What to show in the editor: one line per paragraph or subtitle. */
export const editableContent = (text: TextWithSentences, lang: string) => joinSentences(text.sentences, lang);

export const isRecording = (t: { source_type: TextSource }) => t.source_type === "video" || t.source_type === "audio";
/** A piece of a clip, that sounds, and is seen, as it was recorded. */
export const inClip = (s: Pick<Sentence, "start_s">) => s.start_s !== null;
/** Has its own voice, or a place in the recording. */
export const hasSound = (s: Sentence) => !!s.audio_path || inClip(s);

const AT_ONCE = 4;
/** Sentences recorded or being recorded: two screens asking for the same one pay for it once. */
const recording = new Map<string, Promise<Recorded>>();

/** Has a sentence read, unless it already was, and keeps it. */
export function voiceSentence(userId: string, s: Sentence, settings: Settings, lang: string): Promise<Recorded> {
  if (s.audio_path) return Promise.resolve({ audio_path: s.audio_path, audio_path_2: s.audio_path_2 });
  const key = `${s.id} ${s.content}`;
  const already = recording.get(key);
  if (already) return already;
  const job = (async () => {
    const recorded = await record(userId, s.content, settings, lang, { one: inClip(s) });
    // Rewritten in the meantime, it would be the voice of something else.
    must(await supabase.from("sentences").update(recorded).eq("id", s.id).eq("content", s.content));
    patchSentence(s, recorded);
    return recorded;
  })();
  recording.set(key, job);
  job.catch(() => recording.delete(key));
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

/** Translates the sentences that lack a translation and saves them. */
export async function translateSentences(sentences: Sentence[], settings: Settings, langs: Langs): Promise<Sentence[]> {
  const missing = sentences.filter((s) => !s.translation);
  if (!missing.length) return sentences;
  const out = await translateSegments(settings.models.chat, missing.map((s) => s.content), langs);
  if (out.length !== missing.length || out.some((x) => !x.translation)) throw new Error(tr("err.translation"));
  // A picture says it faster than words: until there is one, an emoji will do.
  const byId = new Map(missing.map((s, i) => [s.id, { translation: out[i].translation, emoji: s.emoji ?? (s.image_path ? null : out[i].emoji), reading: s.reading ?? out[i].reading }]));
  // They are already here: they show now, and are saved meanwhile.
  missing.forEach((s) => patchSentence(s, byId.get(s.id)!));
  await eachOf([...byId], 6, async ([id, fields]) => {
    must(await supabase.from("sentences").update(fields).eq("id", id));
  });
  return sentences.map((s) => ({ ...s, ...byId.get(s.id) }));
}

/** By heart means by heart: with less than this it is worth another go. */
const BY_HEART = 0.9;
export const isComplete = (step: TextStep, score: number) => step !== "recite" || score >= BY_HEART;

/** Marks a step as done, connection or not. `lesson` 0 is the text as a whole. */
export function completeStep(textId: string, step: TextStep, score: number | null, lesson: number) {
  patchStep(textId, step, lesson);
  outbox().add({
    id: crypto.randomUUID(),
    type: "step",
    args: { p_text_id: textId, p_step: step, p_score: score, p_at: new Date().toISOString(), p_lesson: lesson },
  });
}
