/** Cards the AI proposes for a text. The learner decides which ones stay. */
import { suggestChunks, type ChunkSuggestion } from "./ai";
import type { Langs } from "./languages";
import type { Settings } from "./settings";
import { supabase, must } from "./supabase";
import type { TextWithSentences } from "./types";

export type CardDraft = ChunkSuggestion & { id: string; keep: boolean };
/** Where they wait: they cost money and time, so they are kept until you create or discard them. */
export const cardsDraft = (textId: string) => `chunks.${textId}`;

/** Chunks you already have, from any text, that appear in this one: they are skipped. */
async function knownIn(content: string): Promise<string[]> {
  const page = 1000; // the API never returns more at once
  const haystack = content.toLocaleLowerCase();
  const known: string[] = [];
  for (let from = 0; ; from += page) {
    const rows = must(await supabase.from("items").select("target").order("id").range(from, from + page - 1)) as { target: string }[];
    known.push(...rows.map((r) => r.target).filter((t) => haystack.includes(t.toLocaleLowerCase())));
    if (rows.length < page) return [...new Set(known)];
  }
}

export async function suggestCards(text: TextWithSentences, settings: Settings, langs: Langs): Promise<string> {
  const found = await suggestChunks(settings.models.chat, text.content, await knownIn(text.content), langs);
  return JSON.stringify(found.map((c): CardDraft => ({ ...c, id: crypto.randomUUID(), keep: true })));
}
