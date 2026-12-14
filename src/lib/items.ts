import { uploadMedia, removeMedia, toWebp } from "./media";
import { generateImage, textToSpeech } from "./openrouter";
import { meaningImagePrompt, mnemonicImagePrompt } from "./ai";
import { newCardFields } from "./srs";
import { supabase, must } from "./supabase";
import type { Settings } from "./settings";
import type { Item } from "./types";

export type NewChunk = { target: string; meaning: string; context?: string | null; kind?: string | null };

/**
 * Saves chunks as items with a recognition card each, then generates audio
 * for every item (audio is cheap and always wanted).
 */
export async function createItems(
  userId: string,
  textId: string,
  chunks: NewChunk[],
  settings: Settings,
  onProgress?: (done: number, total: number) => void,
): Promise<Item[]> {
  if (!chunks.length) return [];
  const items = must(
    await supabase
      .from("items")
      .insert(chunks.map((c) => ({ text_id: textId, target: c.target.trim(), meaning: c.meaning.trim(), context: c.context ?? null, kind: c.kind ?? null })))
      .select(),
  ) as Item[];
  must(await supabase.from("cards").insert(items.map((i) => ({ item_id: i.id, direction: "recognition", ...newCardFields() }))));

  let done = 0;
  onProgress?.(0, items.length);
  for (const item of items) {
    try {
      await generateItemAudio(userId, item, settings);
    } catch (e) {
      console.warn("Audio failed for", item.target, e);
    }
    onProgress?.(++done, items.length);
  }
  return items;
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
