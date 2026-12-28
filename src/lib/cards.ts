/** The words worth keeping from a text of yours. */
import { suggestChunks } from "./ai";
import type { Langs } from "./languages";
import type { NewChunk } from "./items";
import type { Settings } from "./settings";
import { supabase, must } from "./supabase";
import type { TextWithSentences } from "./types";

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

export async function findWords(text: TextWithSentences, settings: Settings, langs: Langs): Promise<NewChunk[]> {
  const found = await suggestChunks(settings.models.chat, text.content, await knownIn(text.content), langs);
  return found.map((c) => ({ ...c, id: crypto.randomUUID() }));
}
