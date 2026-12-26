"use client";

import { MediaImage } from "@/components/ui";
import { textDir } from "@/lib/languages";
import type { Sentence } from "@/lib/types";

/** The text, sentence by sentence, with its pictures. Tapping one plays it. */
export default function TextBody({
  sentences,
  lang,
  playing = null,
  word = null,
  showTranslation = false,
  onPick,
}: {
  sentences: Sentence[];
  lang: string;
  playing?: number | null;
  /** Word of the sentence that is sounding. */
  word?: number | null;
  showTranslation?: boolean;
  onPick?: (index: number) => void;
}) {
  const paragraphs = new Map<number, number[]>();
  sentences.forEach((s, i) => paragraphs.set(s.paragraph, [...(paragraphs.get(s.paragraph) ?? []), i]));
  return (
    <div dir={textDir(lang)} lang={lang} className="space-y-5 text-xl font-bold leading-9">
      {[...paragraphs.values()].map((indexes) => {
        const first = sentences[indexes[0]];
        return (
          <div key={first.id} className={first.emoji ? "flex items-start gap-3" : ""}>
            {first.emoji && <span aria-hidden className="text-3xl leading-9">{first.emoji}</span>}
            {first.image_path && <MediaImage path={first.image_path} alt="" className="mb-2 aspect-square w-full max-w-sm bg-white" />}
            <div>
              {indexes.map((i) => {
                const s = sentences[i];
                const cls = `rounded px-0.5 text-start ${playing === i ? "bg-accent-soft" : ""}`;
                const content = playing === i && word !== null ? <Spoken text={s.content} word={word} /> : s.content;
                return (
                  <span key={s.id}>
                    {onPick ? (
                      <button type="button" className={`${cls} inline hover:bg-accent-soft/60`} onClick={() => onPick(i)}>{content}</button>
                    ) : (
                      <span className={cls}>{content}</span>
                    )}{" "}
                    {showTranslation && s.translation && (
                      <span dir="auto" lang="" className="block pb-2 text-base font-semibold leading-7 text-muted">{s.translation}</span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Colour only: bold letters are wider and would make the line jump at every word. */
function Spoken({ text, word }: { text: string; word: number }) {
  let n = -1;
  return text.split(/(\s+)/).map((part, i) => {
    if (part.trim()) n++;
    return part.trim() && n === word ? <span key={i} className="rounded bg-accent text-on-accent">{part}</span> : part;
  });
}
