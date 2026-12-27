"use client";

import { Check, Eye, EyeOff, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Read } from "@/components/Read";
import { useT } from "@/lib/i18n";
import { Ask, Cue, Footer, isLetter, Meaning, Speakers, Target, type ExerciseProps } from "./parts";

/** Say it from memory with only the picture, then see whether it was right. */
export default function Recall({ sentences, s, player, onNext }: ExerciseProps) {
  const t = useT();
  const sentence = sentences[s];
  const [shown, setShown] = useState(false);
  // A picture tells the story; an emoji alone rarely says which phrase it is.
  const [meaning, setMeaning] = useState(!sentence.image_path);
  function show() {
    setShown(true);
    void player.play(s).catch(() => {});
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement)?.closest("button")) return;
      if (!shown && (e.key === "Enter" || e.key === " ")) show();
      else if (shown && e.key === "1") onNext(false);
      else if (shown && (e.key === "2" || e.key === "Enter")) onNext(true);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-5 py-4">
        <Ask label="ask.recall" />
        <Cue sentence={sentence} />
        {(meaning || shown) && sentence.translation ? (
          <Meaning big={isLetter(sentence)}>{sentence.translation}</Meaning>
        ) : (
          sentence.translation && <button className="btn btn-icon mx-auto" onClick={() => setMeaning(true)} aria-label={t("translation")}><EyeOff className="size-6" /></button>
        )}
        {shown && (
          <div className="animate-pop space-y-4">
            <Target className={isLetter(sentence) ? "text-8xl" : ""}><Read {...sentence} meaning={sentence.translation} /></Target>
            <Speakers s={s} sentences={sentences} player={player} />
          </div>
        )}
      </div>
      {!shown ? (
        <Footer>
          <button className="btn btn-primary btn-big" onClick={show}><Eye className="size-6" /> {t("show")}</button>
        </Footer>
      ) : (
        <Footer>
          <div className="grid grid-cols-2 gap-3">
            <button className="btn btn-big text-danger" onClick={() => onNext(false)}><X className="size-7" strokeWidth={3} /> {t("notYet")}</button>
            <button className="btn btn-primary btn-big" onClick={() => onNext(true)}><Check className="size-7" strokeWidth={3} /> {t("knewIt")}</button>
          </div>
        </Footer>
      )}
    </>
  );
}
