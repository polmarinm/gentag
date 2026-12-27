"use client";

import { Eye, EyeOff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppShell";
import { AidButton, Over, useAid } from "@/components/Read";
import { useT } from "@/lib/i18n";
import { language } from "@/lib/languages";
import { piecesOf } from "@/lib/lesson";
import { blockOf, withHelp } from "@/lib/reading";
import { useRemembered } from "@/lib/remembered";
import { playClip } from "@/lib/sound";
import type { Item } from "@/lib/types";
import { nextTake, takesOf } from "@/lib/voices";
import { lettersOf } from "@/lib/words";
import { Cue, Footer, isLetter, Meaning, Speakers, Target, type ExerciseProps } from "./parts";

/** Translations are open until you close them; then they stay closed. */
function useTranslationOpen(): [boolean, () => void] {
  const [saved, save] = useRemembered("gentag.translation");
  const open = saved !== "0";
  return [open, () => save(open ? "0" : "1")];
}

/** See it, hear it, and tap what you don't know. */
export default function Meet({ sentences, s, items, player, onNext }: ExerciseProps) {
  const t = useT();
  const { settings, langs } = useApp();
  const [aid] = useAid();
  const sentence = sentences[s];
  const [open, toggle] = useTranslationOpen();
  const [tapped, setTapped] = useState<Item | null>(null);
  const pieces = useMemo(() => {
    const found = piecesOf(sentence, items.filter((i) => i.sentence_id === sentence.id), langs.targetCode);
    // A card that is the whole sentence says nothing its translation doesn't.
    const whole = found.every((p) => !p.word || (p.item && p.item === found[0].item));
    return whole ? found.map((p) => ({ ...p, item: null })) : found;
  }, [sentence, items, langs.targetCode]);
  const help = withHelp(sentence.content, sentence.reading, langs.targetCode, aid);
  const letter = isLetter(sentence);
  const block = blockOf(sentence.content);
  /** One or two characters to learn by their shape need room, more so a Chinese one. */
  const short = !!language(langs.targetCode).reads && lettersOf(sentence.content).length < 4;
  const { play } = player;
  useEffect(() => void play(s).catch(() => {}), [play, s]);

  function tap(item: Item | null) {
    // A word without a card of its own: the whole sentence explains it.
    if (!item) return open ? undefined : toggle();
    setTapped(item);
    const take = nextTake(takesOf(item, settings.voices));
    if (take) void playClip(take.path).catch(() => {});
  }

  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-5 py-4">
        <Cue sentence={sentence} />
        <Target className={letter ? "text-9xl" : short ? "text-6xl" : ""}>
          {pieces.map((p, i) => {
            if (!p.word) return p.text;
            const { from, to, over } = help[i];
            const sounding = player.playing === s && !!player.span && player.span.from < to && player.span.to > from;
            const chosen = tapped && p.item === tapped;
            return (
              <button key={i} onClick={() => tap(p.item)}
                className={`rounded-lg px-0.5 ${sounding ? "bg-accent text-on-accent" : chosen ? "bg-accent-soft text-accent" : ""} ${p.item ? "underline decoration-border decoration-dotted decoration-4 underline-offset-8" : ""}`}>
                <Over over={over === sentence.translation ? null : over}>{p.text}</Over>
              </button>
            );
          })}
        </Target>
        {letter && block.length > 0 && <p lang={langs.targetCode} className="text-center text-3xl font-black text-muted">{block.join(" + ")}</p>}
        <div className="flex min-h-16 flex-col items-center justify-center gap-1" aria-live="polite">
          {tapped && (
            <p className="animate-pop rounded-2xl bg-accent-soft px-4 py-2 text-center font-extrabold text-accent">
              {tapped.target} <span className="font-bold text-foreground">= {tapped.meaning}</span>
            </p>
          )}
          {open && sentence.translation && <Meaning big={letter}>{sentence.translation}</Meaning>}
        </div>
        <div className="flex items-center justify-center gap-3">
          <Speakers s={s} sentences={sentences} player={player} />
          {sentence.translation && (
            <button className={`btn h-11 w-11 px-0 ${open ? "text-accent" : ""}`} onClick={toggle} aria-pressed={open} aria-label={t("translation")}>
              {open ? <Eye className="size-6" /> : <EyeOff className="size-6" />}
            </button>
          )}
          {!letter && <AidButton />}
        </div>
      </div>
      <Footer onClick={() => onNext(true)} />
    </>
  );
}
