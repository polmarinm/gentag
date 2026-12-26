import type { TextWithSentences } from "@/lib/types";

/** `update` changes what is on screen; saving is up to whoever calls it. */
export type TextProps = { text: TextWithSentences; update: (fields: Partial<TextWithSentences>) => void };
