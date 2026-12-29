/**
 * All a text of yours needs to be like Gentag's own: what it means, its words and its
 * voices. It is done behind the scenes, whenever the text is seen, and each thing
 * shows as it arrives (`cache.ts`). What fails is tried again the next time.
 */
import { recent } from "./cache";
import { findWords } from "./cards";
import { createItems, itemsQuery, linkToSentences, voiceItems } from "./items";
import type { Langs } from "./languages";
import { notify } from "./notice";
import { findApiKey } from "./openrouter";
import type { Settings } from "./settings";
import { hasSound, translateSentences, voiceSentence, voiceSentences } from "./texts";
import type { Sentence, TextWithSentences } from "./types";

export type Who = { userId: string; settings: Settings; langs: Langs };
const working = new Map<string, Promise<void>>();

/** Whoever takes all the words out of a text doesn't want them back. */
const mark = (textId: string) => `gentag.words.${textId}`;
const looked = (textId: string) => {
  try {
    return !!localStorage.getItem(mark(textId));
  } catch {
    return true;
  }
};
const noteLooked = (textId: string) => {
  try {
    localStorage.setItem(mark(textId), "1");
  } catch {}
};

/** The words of a text, if it has none yet. */
export async function addWords(text: TextWithSentences, { userId, settings, langs }: Who): Promise<void> {
  if ((await recent(itemsQuery(text.id), 0)).length) return noteLooked(text.id);
  await createItems(userId, text.id, linkToSentences(await findWords(text, settings, langs), text.sentences), settings, langs.targetCode);
  noteLooked(text.id);
}

const lacks = (text: TextWithSentences) => ({
  meaning: text.sentences.some((s) => !s.translation),
  words: !looked(text.id),
  voice: text.sentences.some((s) => !hasSound(s)),
});

/** Words without a good voice, for lack of credit: each time the app opens, it is tried again. */
const retried = new Set<string>();
async function voiceWords(textId: string, { userId, settings, langs }: Who) {
  if (retried.has(textId) || !(await findApiKey())) return;
  retried.add(textId);
  await voiceItems(userId, await recent(itemsQuery(textId), 0), settings, langs.targetCode);
}

/** Asks for whatever is missing. Two screens at once ask for it once. */
export function getReady(text: TextWithSentences, who: Who): Promise<void> {
  const already = working.get(text.id);
  if (already) return already;
  const need = lacks(text);
  if (!text.catalog_text_id && !need.words) void voiceWords(text.id, who).catch(() => {});
  if (text.catalog_text_id || !(need.meaning || need.words || need.voice)) return Promise.resolve();
  const job = (async () => {
    if (!(await findApiKey())) return;
    const results = await Promise.allSettled([
      need.meaning && translateSentences(text.sentences, who.settings, who.langs),
      need.words && addWords(text, who),
      need.voice && voiceSentences(who.userId, text.sentences, who.settings, who.langs.targetCode).then(({ error }) => { if (error) throw error; }),
    ]);
    // Said once: they usually fail for the same reason.
    const failed = results.find((r) => r.status === "rejected");
    if (failed) notify((failed.reason as Error).message);
  })().finally(() => working.delete(text.id));
  working.set(text.id, job);
  return job;
}

/** A line written again needs its meaning and, if it doesn't sound in a clip, its voice. */
export async function renewLine(line: Sentence | undefined, { userId, settings, langs }: Who): Promise<void> {
  if (!line || !(await findApiKey())) return;
  await Promise.allSettled([translateSentences([line], settings, langs), !hasSound(line) && voiceSentence(userId, line, settings, langs.targetCode)]);
}
