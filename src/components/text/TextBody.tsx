"use client";

import { textDir } from "@/lib/languages";
import type { Sentence } from "@/lib/types";

/** The text, sentence by sentence. Tapping one plays it. */
export default function TextBody({
  sentences,
  lang,
  playing = null,
  showTranslation = false,
  onPick,
}: {
  sentences: Sentence[];
  lang: string;
  playing?: number | null;
  showTranslation?: boolean;
  onPick?: (index: number) => void;
}) {
  const paragraphs = new Map<number, number[]>();
  sentences.forEach((s, i) => paragraphs.set(s.paragraph, [...(paragraphs.get(s.paragraph) ?? []), i]));
  return (
    <div dir={textDir(lang)} lang={lang} className="space-y-3 text-lg leading-9">
      {[...paragraphs.values()].map((indexes) => (
        <div key={sentences[indexes[0]].id}>
          {indexes.map((i) => {
            const s = sentences[i];
            const cls = `rounded px-0.5 text-start ${playing === i ? "bg-accent-soft" : ""}`;
            return (
              <span key={s.id}>
                {onPick ? (
                  <button type="button" className={`${cls} inline hover:bg-accent-soft/60`} onClick={() => onPick(i)}>{s.content}</button>
                ) : (
                  <span className={cls}>{s.content}</span>
                )}{" "}
                {showTranslation && s.translation && (
                  <span dir="auto" lang="" className="block pb-2 text-base leading-7 text-muted">{s.translation}</span>
                )}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
