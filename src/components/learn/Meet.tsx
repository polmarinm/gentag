"use client";

import { Eye, EyeOff } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useApp } from "@/components/AppShell";
import { useT } from "@/lib/i18n";
import { piecesOf } from "@/lib/lesson";
import { playClip } from "@/lib/sound";
import type { Item } from "@/lib/types";
import { nextTake, takesOf } from "@/lib/voices";
import { Cue, Footer, Meaning, Speakers, Target, type ExerciseProps } from "./parts";

/** Translations are open until you close them; then they stay closed. */
const OPEN = "gentag.translation";
const watchers = new Set<() => void>();
const isOpen = () => {
  try {
    return localStorage.getItem(OPEN) !== "0";
  } catch {
    return true;
  }
};
const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
function useTranslationOpen(): [boolean, () => void] {
  const open = useSyncExternalStore(watch, isOpen, () => true);
  return [open, () => {
    try {
      localStorage.setItem(OPEN, open ? "0" : "1");
    } catch {}
    watchers.forEach((f) => f());
  }];
}

/** See it, hear it, and tap what you don't know. */
export default function Meet({ sentences, s, items, player, onNext }: ExerciseProps) {
  const t = useT();
  const { settings } = useApp();
  const sentence = sentences[s];
  const [open, toggle] = useTranslationOpen();
  const [tapped, setTapped] = useState<Item | null>(null);
  const pieces = useMemo(() => {
    const found = piecesOf(sentence.content, items.filter((i) => i.sentence_id === sentence.id));
    // A card that is the whole sentence says nothing its translation doesn't.
    const whole = found.every((p) => !p.text.trim() || (p.item && p.item === found[0].item));
    return whole ? found.map((p) => ({ ...p, item: null })) : found;
  }, [sentence, items]);
  const { play } = player;
  useEffect(() => void play(s).catch(() => {}), [play, s]);

  function tap(item: Item | null) {
    // A word without a card of its own: the whole sentence explains it.
    if (!item) return open ? undefined : toggle();
    setTapped(item);
    const take = nextTake(takesOf(item, settings.voices));
    if (take) void playClip(take.path).catch(() => {});
  }

  let word = -1;
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-5 py-4">
        <Cue sentence={sentence} />
        <Target>
          {pieces.map((p, i) => {
            if (!p.text.trim()) return p.text;
            word++;
            const sounding = player.playing === s && player.word === word;
            const chosen = tapped && p.item === tapped;
            return (
              <button key={i} onClick={() => tap(p.item)}
                className={`rounded-lg px-0.5 ${sounding ? "bg-accent text-on-accent" : chosen ? "bg-accent-soft text-accent" : ""} ${p.item ? "underline decoration-border decoration-dotted decoration-4 underline-offset-8" : ""}`}>
                {p.text}
              </button>
            );
          })}
        </Target>
        <div className="flex min-h-16 flex-col items-center justify-center gap-1" aria-live="polite">
          {tapped && (
            <p className="animate-pop rounded-2xl bg-accent-soft px-4 py-2 text-center font-extrabold text-accent">
              {tapped.target} <span className="font-bold text-foreground">= {tapped.meaning}</span>
            </p>
          )}
          {open && sentence.translation && <Meaning>{sentence.translation}</Meaning>}
        </div>
        <div className="flex items-center justify-center gap-3">
          <Speakers s={s} sentences={sentences} player={player} />
          {sentence.translation && (
            <button className={`btn h-11 w-11 px-0 ${open ? "text-accent" : ""}`} onClick={toggle} aria-pressed={open} aria-label={t("translation")}>
              {open ? <Eye className="size-6" /> : <EyeOff className="size-6" />}
            </button>
          )}
        </div>
      </div>
      <Footer onClick={() => onNext(true)} />
    </>
  );
}
