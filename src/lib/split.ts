/**
 * A long text of yours is learned in lessons of a few sentences. Each one is made
 * when it starts, with the sentences that by then have the fewest words you haven't
 * met: what you learn in one makes the next ones easier. No AI, and no cost.
 */
import { same } from "./lesson";
import type { Sentence } from "./types";
import { wordsOf } from "./words";

/** More than this doesn't fit in one sitting. */
export const MOST = 6;

/** How many lessons a number of sentences makes: of four to six each, as even as they come. */
export const lessonsIn = (sentences: number) => Math.ceil(sentences / MOST);

/** The words of a text as they are compared: "Hej!" and "hej" are the same one. */
export const wordSet = (content: string, lang: string) => new Set(wordsOf(content, lang).map(same).filter(Boolean));

/**
 * The ids of the sentences for the next lesson, out of the ones that have none: those
 * that together bring the fewest words you haven't met (`met`: the ones you have), the
 * shortest if there are several. So "Jeg er her" goes with "Er du her?", and not with
 * two short ones that share nothing.
 */
export function easiest(sentences: Pick<Sentence, "id" | "content" | "lesson">[], met: Set<string>, lang: string): string[] {
  const left = sentences.filter((s) => s.lesson === null).map(({ id, content }) => ({ id, length: content.length, news: [...wordSet(content, lang)].filter((w) => !met.has(w)) }));
  const size = Math.ceil(left.length / Math.max(1, lessonsIn(left.length)));
  let best = { ids: [] as string[], news: Infinity, length: Infinity };
  // Each one in turn starts a lesson, and brings the ones closest to what it already teaches.
  for (const first of left) {
    const ids = [first.id];
    const learned = new Set(first.news);
    let length = first.length;
    while (ids.length < size && learned.size <= best.news) {
      let next = { s: first, news: Infinity };
      for (const s of left) {
        if (ids.includes(s.id)) continue;
        const news = s.news.filter((w) => !learned.has(w)).length;
        if (news < next.news || (news === next.news && s.length < next.s.length)) next = { s, news };
      }
      next.s.news.forEach((w) => learned.add(w));
      ids.push(next.s.id);
      length += next.s.length;
    }
    if (ids.length === size && (learned.size < best.news || (learned.size === best.news && length < best.length))) best = { ids, news: learned.size, length };
  }
  return best.ids;
}
