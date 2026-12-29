import { removeMedia, shrink, uploadMedia } from "./media";
import { findApiKey, generateImage } from "./openrouter";
import { meaningImagePrompt, mnemonicImagePrompt } from "./ai";
import { cache, keys, optimistic, patchItem, stale } from "./cache";
import { cutReading } from "./reading";
import { supabase, must } from "./supabase";
import type { Settings } from "./settings";
import { LEECH_LAPSES, State } from "./srs";
import type { CardRow, Item, Sentence, TextRow, TextWithSentences } from "./types";
import { isReserve, type Line } from "./voices";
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

/** Saves chunks as items with a recognition card each. Their voices arrive later, on their own. Without a text, they are loose. */
export async function createItems(userId: string, textId: string | null, chunks: NewChunk[], settings: Settings, lang: string): Promise<Item[]> {
  if (!chunks.length) return [];
  const items = must(await supabase.rpc("save_items", { p_text_id: textId, p_items: chunks })) as Item[];
  stale(["items"], keys.queue);
  void findApiKey().then((key) => (key ? voiceItems(userId, items, settings, lang) : 0));
  return items;
}

export type ItemWithCards = Item & { cards: Pick<CardRow, "direction" | "state" | "lapses">[] };
export const itemsQuery = (textId: string) => ({
  queryKey: keys.items(textId),
  queryFn: async () => must(await supabase.from("items").select("*, cards(direction, state, lapses)").eq("text_id", textId).order("position").order("created_at")) as ItemWithCards[],
});

/** How well you know a word: from no bars, a new one, to three, when you can also say it. */
export function strengthOf({ cards }: Pick<ItemWithCards, "cards">): { bars: 0 | 1 | 2 | 3; hard: boolean } {
  const state = cards.find((c) => c.direction === "recognition")?.state ?? State.New;
  const says = cards.some((c) => c.direction === "production");
  return { bars: state === State.New ? 0 : state !== State.Review ? 1 : says ? 3 : 2, hard: cards.some((c) => c.lapses >= LEECH_LAPSES) };
}

/** A word of the collection. `line`: the moment of its clip, if it comes from one. */
export type Kept = ItemWithCards & { sentence: (Omit<Line, "media_path"> & { studied_at: string | null; text: Pick<TextRow, "media_path"> }) | null; text: Pick<TextRow, "first_studied_at"> | null };
/** Its sentence has been practised: until then it waits with it. */
const hasCome = (i: Kept) => !i.text_id || !!(i.sentence ?? { studied_at: i.text?.first_studied_at }).studied_at;
const PAGE = 1000;

/** Every word you are learning, the latest first: those of the sentences you have studied and the loose ones. */
export const collectionQuery = {
  queryKey: keys.collection,
  queryFn: async (): Promise<Kept[]> => {
    const all: Kept[] = [];
    // The API never returns more at once.
    for (let from = 0; ; from += PAGE) {
      const page = must(await supabase.from("items")
        .select("*, cards(direction, state, lapses), sentence:sentences(words, start_s, end_s, studied_at, text:texts(media_path)), text:texts!items_text_id_fkey(first_studied_at)")
        .order("created_at", { ascending: false }).order("position").order("id").range(from, from + PAGE - 1)) as unknown as Kept[];
      all.push(...page);
      if (page.length < PAGE) return all.filter(hasCome);
    }
  },
};

/** One written by hand: it is in the list at once, and saved behind. `onPhotoFailed`: the word is safe, its picture isn't. */
export async function addWord(userId: string, text: TextWithSentences | null, typed: { target: string; meaning: string }, photo: Blob | null, settings: Settings, lang: string, onPhotoFailed: (e: unknown) => void) {
  const [chunk] = linkToSentences([{ id: crypto.randomUUID(), ...typed }], text?.sentences ?? []);
  const list = text ? keys.items(text.id) : keys.collection;
  const shown = { ...chunk, text_id: text?.id ?? null, position: 0, cards: [], mnemonic: null, audio_path: null, audio_path_2: null, sentence: null } as unknown as Kept;
  await optimistic([list], () => cache.setQueryData<ItemWithCards[]>(list, (all = []) => (text ? [...all, shown] : [shown, ...all])), async () => {
    const [made] = await createItems(userId, text?.id ?? null, [chunk], settings, lang);
    if (made && photo) await keepItemImage(userId, made, photo, "meaning").catch(onPhotoFailed);
  });
}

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
