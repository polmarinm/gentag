import type { Sentence, TextWithSentences } from "@/lib/types";

/** `update` changes what is on screen; saving is up to whoever calls it. */
export type TextProps = { text: TextWithSentences; update: (fields: Partial<TextWithSentences> | ((now: TextWithSentences) => Partial<TextWithSentences>)) => void };

/** Voices and translations arrive at the same time: each only touches what it brings. */
export const merge = <K extends keyof Sentence>(news: Sentence[], ...keys: K[]) => (now: TextWithSentences) => ({
  sentences: now.sentences.map((s) => {
    const found = news.find((x) => x.id === s.id);
    return found ? { ...s, ...Object.fromEntries(keys.map((k) => [k, found[k]])) } : s;
  }),
});
