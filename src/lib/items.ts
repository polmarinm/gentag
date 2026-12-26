import { uploadMedia, removeMedia, toWebp } from "./media";
import { generateImage, textToSpeech } from "./openrouter";
import { meaningImagePrompt, mnemonicImagePrompt } from "./ai";
import { supabase, must } from "./supabase";
import type { Settings } from "./settings";
import type { Item, Sentence } from "./types";

/** Keep the same `id` when trying again: a chunk is saved only once. */
export type NewChunk = {
  id: string;
  target: string;
  meaning: string;
  context?: string | null;
  kind?: string | null;
  sentence_id?: string | null;
};

/** Finds the sentence each chunk comes from, and uses it as context. */
export function linkToSentences(chunks: NewChunk[], sentences: Sentence[]): NewChunk[] {
  return chunks.map(({ id, target, meaning, context, kind }) => {
    const needle = target.trim().toLocaleLowerCase();
    const sentence =
      sentences.find((s) => s.content === context) ?? sentences.find((s) => s.content.toLocaleLowerCase().includes(needle));
    return { id, target, meaning, kind: kind ?? null, context: context ?? sentence?.content ?? null, sentence_id: sentence?.id ?? null };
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
  onProgress?: (done: number, total: number) => void,
): Promise<{ items: Item[]; failed: number }> {
  if (!chunks.length) return { items: [], failed: 0 };
  const items = must(await supabase.rpc("save_items", { p_text_id: textId, p_items: chunks })) as Item[];
  return { items, failed: await voiceItems(userId, items, settings, onProgress) };
}

/** Generates the audio that is missing. Returns how many are still without it. */
export async function voiceItems(
  userId: string,
  items: Item[],
  settings: Settings,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const missing = items.filter((i) => !i.audio_path);
  let failed = 0;
  for (const [k, item] of missing.entries()) {
    onProgress?.(k, missing.length);
    try {
      await generateItemAudio(userId, item, settings);
    } catch (e) {
      console.warn("Audio failed for", item.target, e);
      // The first one failing means a key or connection problem: the rest would too.
      if (k === 0) return missing.length;
      failed++;
    }
  }
  onProgress?.(missing.length, missing.length);
  return failed;
}

export async function generateItemAudio(userId: string, item: Item, settings: Settings): Promise<string> {
  const mp3 = await textToSpeech(settings.models.tts, settings.models.ttsVoice, item.target);
  const path = await uploadMedia(userId, "audio", mp3, "mp3");
  must(await supabase.from("items").update({ audio_path: path }).eq("id", item.id));
  await removeMedia([item.audio_path]);
  return path;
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
  const path = await uploadMedia(userId, "images", await toWebp(raw, 512, 0.8), "webp");
  const field = which === "meaning" ? "image_path" : "mnemonic_image_path";
  must(await supabase.from("items").update({ [field]: path }).eq("id", item.id));
  await removeMedia([which === "meaning" ? item.image_path : item.mnemonic_image_path]);
  return path;
}

export async function deleteItem(item: Item) {
  must(await supabase.from("items").delete().eq("id", item.id));
  await removeMedia([item.audio_path, item.image_path, item.mnemonic_image_path]);
}
