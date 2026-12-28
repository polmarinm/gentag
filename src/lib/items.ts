import { removeMedia, shrink, uploadMedia } from "./media";
import { findApiKey, generateImage } from "./openrouter";
import { meaningImagePrompt, mnemonicImagePrompt } from "./ai";
import { cutReading } from "./reading";
import { supabase, must } from "./supabase";
import type { Settings } from "./settings";
import type { Item, Sentence } from "./types";
import { eachOf, record } from "./voicing";

/** Keep the same `id` when trying again: a chunk is saved only once. */
export type NewChunk = {
  id: string;
  target: string;
  meaning: string;
  context?: string | null;
  kind?: string | null;
  sentence_id?: string | null;
  reading?: string | null;
};

/** Finds the sentence each chunk comes from, and uses it as context. */
export function linkToSentences(chunks: NewChunk[], sentences: Sentence[]): NewChunk[] {
  return chunks.map(({ id, target, meaning, context, kind }) => {
    const needle = target.trim().toLocaleLowerCase();
    const sentence =
      sentences.find((s) => s.content === context) ?? sentences.find((s) => s.content.toLocaleLowerCase().includes(needle));
    return { id, target, meaning, kind: kind ?? null, context: context ?? sentence?.content ?? null, sentence_id: sentence?.id ?? null,
      reading: sentence ? cutReading(sentence.content, sentence.reading, target.trim()) : null };
  });
}

/**
 * Saves chunks as items with a recognition card each, then gives each its voice.
 * `failed` counts the ones left without it; voiceItems() tries again.
 */
export async function createItems(
  userId: string,
  textId: string,
  chunks: NewChunk[],
  settings: Settings,
  lang: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ items: Item[]; failed: number }> {
  if (!chunks.length) return { items: [], failed: 0 };
  const items = must(await supabase.rpc("save_items", { p_text_id: textId, p_items: chunks })) as Item[];
  return { items, failed: (await findApiKey()) ? await voiceItems(userId, items, settings, lang, onProgress) : 0 };
}

/** Generates the audio that is missing. Returns how many are still without it. */
export async function voiceItems(
  userId: string,
  items: Item[],
  settings: Settings,
  lang: string,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const missing = items.filter((i) => !i.audio_path);
  let done = 0;
  let failed = 0;
  onProgress?.(0, missing.length);
  await eachOf(missing, AT_ONCE, async (item) => {
    // If none of the first ones works, it is the key or the connection: the rest would fail too.
    if (failed >= AT_ONCE && !done) return void failed++;
    try {
      await generateItemAudio(userId, item, settings, lang);
      onProgress?.(++done, missing.length);
    } catch {
      failed++;
    }
  });
  return failed;
}

const AT_ONCE = 4;

export async function generateItemAudio(userId: string, item: Item, settings: Settings, lang: string) {
  const recorded = await record(userId, item.target, settings, lang);
  must(await supabase.from("items").update(recorded).eq("id", item.id));
  await removeMedia([item.audio_path, item.audio_path_2]);
}

export async function generateItemImage(
  userId: string,
  item: Item,
  settings: Settings,
  which: "meaning" | "mnemonic",
): Promise<string> {
  const prompt =
    which === "meaning"
      ? meaningImagePrompt(item.meaning, item.context, settings.imageStylePrompt)
      : mnemonicImagePrompt(item.mnemonic ?? "", settings.imageStylePrompt);
  const raw = await generateImage(settings.models.image, prompt);
  const small = await shrink(raw, 512, 0.8);
  const path = await uploadMedia(userId, "images", small.blob, small.ext);
  const field = which === "meaning" ? "image_path" : "mnemonic_image_path";
  must(await supabase.from("items").update({ [field]: path }).eq("id", item.id));
  await removeMedia([which === "meaning" ? item.image_path : item.mnemonic_image_path]);
  return path;
}

export async function deleteItem(item: Item) {
  must(await supabase.from("items").delete().eq("id", item.id));
  await removeMedia([item.audio_path, item.audio_path_2, item.image_path, item.mnemonic_image_path]);
}
