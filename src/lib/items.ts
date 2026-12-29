import { removeMedia, shrink, uploadMedia } from "./media";
import { findApiKey, generateImage } from "./openrouter";
import { meaningImagePrompt, mnemonicImagePrompt } from "./ai";
import { keys, patchItem, stale } from "./cache";
import { cutReading } from "./reading";
import { supabase, must } from "./supabase";
import type { Settings } from "./settings";
import type { CardRow, Item, Sentence } from "./types";
import { isReserve } from "./voices";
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

/** Saves chunks as items with a recognition card each. Their voices arrive later, on their own. */
export async function createItems(userId: string, textId: string, chunks: NewChunk[], settings: Settings, lang: string): Promise<Item[]> {
  if (!chunks.length) return [];
  const items = must(await supabase.rpc("save_items", { p_text_id: textId, p_items: chunks })) as Item[];
  stale(keys.items(textId), keys.queue);
  void findApiKey().then((key) => (key ? voiceItems(userId, items, settings, lang) : 0));
  return items;
}

export type ItemWithCards = Item & { cards: Pick<CardRow, "direction" | "state" | "lapses">[] };
export const itemsQuery = (textId: string) => ({
  queryKey: keys.items(textId),
  queryFn: async () => must(await supabase.from("items").select("*, cards(direction, state, lapses)").eq("text_id", textId).order("position").order("created_at")) as ItemWithCards[],
});

/** Generates the audio that is missing, or that only the reserve voice could read. Returns how many are still without it. */
export async function voiceItems(userId: string, items: Item[], settings: Settings, lang: string): Promise<number> {
  const missing = items.filter((i) => !i.audio_path || (isReserve(i.audio_path) && settings.models.tts.startsWith("google/")));
  let done = 0;
  let failed = 0;
  await eachOf(missing, AT_ONCE, async (item) => {
    // If none of the first ones works, it is the key or the connection: the rest would fail too.
    if (failed >= AT_ONCE && !done) return void failed++;
    try {
      await generateItemAudio(userId, item, settings, lang);
      done++;
    } catch {
      failed++;
    }
  });
  return failed;
}

const AT_ONCE = 4;

export async function generateItemAudio(userId: string, item: Item, settings: Settings, lang: string) {
  const recorded = await record(userId, item.target, settings, lang, { word: true });
  must(await supabase.from("items").update(recorded).eq("id", item.id));
  patchItem(item.id, recorded);
  await removeMedia([item.audio_path, item.audio_path_2]);
  return recorded;
}

/** The two pictures of a card: what it means, and the trick to remember it. */
export type PictureOf = "meaning" | "mnemonic";
const PLACE = { meaning: "image_path", mnemonic: "mnemonic_image_path" } as const;

export async function generateItemImage(userId: string, item: Item, settings: Settings, which: PictureOf) {
  const prompt =
    which === "meaning"
      ? meaningImagePrompt(item.meaning, item.context, settings.imageStylePrompt)
      : mnemonicImagePrompt(item.mnemonic ?? "", settings.imageStylePrompt);
  return keepItemImage(userId, item, await generateImage(settings.models.image, prompt), which);
}

/** Puts a picture on a card, drawn by the AI or from your own photos, instead of the one it had. */
export async function keepItemImage(userId: string, item: Item, picture: Blob, which: PictureOf) {
  const small = await shrink(picture, 640, 0.8);
  return setItemImage(item, which, await uploadMedia(userId, "images", small.blob, small.ext));
}

export async function setItemImage(item: Item, which: PictureOf, path: string | null): Promise<Partial<Item>> {
  const fields = { [PLACE[which]]: path };
  must(await supabase.from("items").update(fields).eq("id", item.id));
  patchItem(item.id, fields);
  await removeMedia([item[PLACE[which]]]);
  return fields;
}

export async function deleteItem(item: Item) {
  must(await supabase.from("items").delete().eq("id", item.id));
  await removeMedia([item.audio_path, item.audio_path_2, item.image_path, item.mnemonic_image_path]);
}
