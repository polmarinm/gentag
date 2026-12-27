"use client";

import { Check, Eye, Lightbulb, Pencil, RotateCcw, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import ItemEditor from "@/components/ItemEditor";
import { Read } from "@/components/Read";
import { AudioButton, MediaImage, Sheet, WhyButton } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { language } from "@/lib/languages";
import { answer, cardAt, ended, position, takenBack, type Line } from "@/lib/line";
import { usePractice } from "@/lib/practice";
import { prepare } from "@/lib/sound";
import { isLeech, previewIntervals, Rating, submitReview, undoReview, type Grade, type QueueCard } from "@/lib/srs";
import type { Item } from "@/lib/types";
import { takesOf } from "@/lib/voices";
import { lettersOf } from "@/lib/words";
import { Footer, Meaning, Target, type Top } from "./parts";

/** "Hard" still works from the keyboard (2), but three buttons are enough. */
const KEYS: Record<string, Grade> = { 1: Rating.Again, 2: Rating.Hard, 3: Rating.Good, 4: Rating.Easy };

/** Learning cards due within this window come back in the same session. */
const LEARN_AHEAD_MS = 20 * 60 * 1000;
/** The second half of a double tap lands on whatever has just appeared. */
const DOUBLE_TAP_MS = 350;

/**
 * Cards that are due, one after the other. Going back shows an answered card
 * with its answer: the same one again changes nothing, another one replaces it.
 */
export default function ReviewBlock({ cards, top, onProgress, onDone }: {
  cards: QueueCard[];
  top: Top;
  onProgress: (at: number, total: number, reached: number) => void;
  onDone: () => void;
}) {
  const t = useT();
  const { settings, langs } = useApp();
  const { count } = usePractice("review");
  const [line, setLine] = useState<Line>({ done: [], queue: cards, at: 0 });
  // Belongs to one showing of one card, so it resets by itself.
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const shownAt = useRef(0);
  const changedAt = useRef(0);
  const answered = useRef<string | null>(null);

  const { done, queue } = line;
  const at = position(line);
  const now = useMemo(() => cardAt(line), [line]);
  const card = now?.card;
  const showing = card ? `${card.id}:${card.reps}:${at}` : null;
  const revealed = !!showing && (!!now?.grade || revealedFor === showing);

  useEffect(() => {
    shownAt.current = Date.now();
    changedAt.current = Date.now();
    answered.current = null;
  }, [showing]);
  useEffect(() => onProgress(at, done.length + queue.length, done.length), [at, done.length, queue.length, onProgress]);
  useEffect(() => prepare(queue.slice(0, 3).flatMap((c) => takesOf(c.item, settings.voices))), [queue, settings.voices]);

  const reveal = useCallback(() => {
    if (!showing || Date.now() - changedAt.current < DOUBLE_TAP_MS) return;
    changedAt.current = Date.now();
    setRevealedFor(showing);
  }, [showing]);

  const grade = useCallback((g: Grade) => {
    // One answer per showing, however many taps arrive.
    if (!now || !revealed || answered.current === showing || Date.now() - changedAt.current < DOUBLE_TAP_MS) return;
    answered.current = showing;
    let next: Line = { ...line, at: at + 1 };
    if (g !== now.grade) {
      takenBack(line).forEach(undoReview);
      const saved = submitReview(now.card, g, Date.now() - shownAt.current, settings);
      const soon = new Date(saved.next.due).getTime() - Date.now() < LEARN_AHEAD_MS;
      next = answer(line, { reviewId: saved.reviewId, card: now.card, grade: g }, soon ? { ...saved.next, item: now.card.item } : null);
      if (now.grade) count(`rated_${now.grade}`, -1);
      else count("reviews");
      count(`rated_${g}`);
    }
    setLine(next);
    if (ended(next)) onDone();
  }, [now, revealed, showing, settings, line, at, count, onDone]);

  const back = () => setLine({ ...line, at: at - 1 });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (editing || e.repeat || (e.target as HTMLElement)?.closest("input, textarea")) return;
      if (e.code === "Space") {
        e.preventDefault();
        reveal();
      } else if (KEYS[e.key]) grade(KEYS[e.key]);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [grade, editing, reveal]);

  if (!card) return top(null);
  const { item } = card;
  const production = card.direction === "production";
  /** A letter or two of another script: that is the picture. */
  const short = !!language(langs.targetCode).reads && lettersOf(item.target).length < 3;
  const intervals = previewIntervals(card);
  const leech = isLeech(card);
  const mnemonics = !item.mnemonic && settings.mnemonicMode !== "off";
  // Always there if you want it; asked for when the card keeps slipping.
  const askMnemonic = mnemonics && (leech || settings.mnemonicMode === "full");
  const setItem = (i: Item) => {
    const edited = (c: QueueCard) => (c.item_id === i.id ? { ...c, item: { ...c.item, ...i } } : c);
    setLine((l) => ({ ...l, queue: l.queue.map(edited), done: l.done.map((d) => ({ ...d, card: edited(d.card) })) }));
  };
  const picture = <Picture item={item} />;
  /** On a card you came back to: whether this is what you answered. */
  const given = (g: Grade) => (now?.grade ? now.grade === g : undefined);

  return (
    <>
      {top(at > 0 ? back : null)}
      <div className="flex min-h-11 items-center justify-between">
        <span className="w-11" />
        {card.state === 0 && <span className="chip">{t("new")}</span>}
        {revealed ? (
          <button className="btn btn-ghost btn-icon" onClick={() => setEditing(true)} aria-label={t("edit")}><Pencil className="size-5" /></button>
        ) : <span className="w-11" />}
      </div>

      <div className="flex flex-1 flex-col justify-center gap-5 py-4" onClick={revealed ? undefined : reveal}>
        {production ? (
          <>
            {picture}
            <Meaning>{item.meaning}</Meaning>
            {!revealed && <p className="text-center font-black">{t("ask.howToSay")}</p>}
            {revealed && <div className="animate-pop"><Target className={short ? "text-8xl" : ""}><Read content={item.target} reading={item.reading} meaning={item.meaning} /></Target></div>}
          </>
        ) : (
          <>
            <Target className={short ? "text-8xl" : "text-4xl"}>{revealed ? <Read content={item.target} reading={item.reading} meaning={item.meaning} /> : item.target}</Target>
            {revealed && <div className="animate-pop space-y-4">{picture}<Meaning big={short && !item.sentence?.emoji}>{item.meaning}</Meaning></div>}
          </>
        )}
        {(revealed || !production) && (
          <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
            <AudioButton key={`${showing}:${production}`} of={item} autoPlay big />
          </div>
        )}
        {revealed && (
          <div className="space-y-3 text-center">
            {item.mnemonic && (
              <div className="rounded-2xl bg-accent-soft p-3 font-bold">
                <Lightbulb className="me-1 inline size-5 text-accent" /> {item.mnemonic}
                <MediaImage path={item.mnemonic_image_path} alt="" className="mx-auto mt-2 size-40" />
              </div>
            )}
            {askMnemonic && (
              <button className="btn" onClick={() => setEditing(true)}><Lightbulb className="size-5 text-recite" /> {t(leech ? "mnemonic.slips" : "mnemonic.add")}</button>
            )}
            <div className="flex flex-wrap items-start justify-center">
              <WhyButton key={card.id} chunk={item.target} context={item.context} />
              {mnemonics && !askMnemonic && <button className="btn btn-ghost" onClick={() => setEditing(true)}><Lightbulb className="size-5" /> {t("mnemonic.short")}</button>}
            </div>
          </div>
        )}
      </div>

      {!revealed ? (
        <Footer>
          <button className="btn btn-primary btn-big" onClick={reveal}><Eye className="size-6" /> {t("show")}</button>
        </Footer>
      ) : (
        <Footer>
          <div className="grid grid-cols-[1fr_1.4fr_1fr] gap-2">
            <GradeButton icon={RotateCcw} label="grade.again" when={intervals[Rating.Again]} onClick={() => grade(Rating.Again)} given={given(Rating.Again)} className="text-danger" />
            <GradeButton icon={Check} label="grade.good" when={intervals[Rating.Good]} onClick={() => grade(Rating.Good)} given={given(Rating.Good)} className="btn-primary" />
            <GradeButton icon={Zap} label="grade.easy" when={intervals[Rating.Easy]} onClick={() => grade(Rating.Easy)} given={given(Rating.Easy)} />
          </div>
        </Footer>
      )}

      {editing && (
        <Sheet onClose={() => setEditing(false)}>
          <ItemEditor key={item.id} item={item} onChange={setItem} />
        </Sheet>
      )}
    </>
  );
}

function GradeButton({ icon: Icon, label, when, onClick, given, className = "" }: {
  icon: typeof Check; label: Key; when: string; onClick: () => void; given?: boolean; className?: string;
}) {
  const t = useT();
  return (
    <button className={`btn min-h-16 flex-col gap-0 px-1 ${className} ${given === false ? "opacity-45" : ""}`} onClick={onClick} aria-pressed={given}>
      <span className="flex items-center gap-1.5 text-base"><Icon className="size-5" strokeWidth={3} /> {t(label)}</span>
      <span className="text-xs font-bold opacity-70">{when}</span>
    </button>
  );
}

/** The card's own picture or, failing that, the one of the sentence it comes from. */
function Picture({ item }: { item: QueueCard["item"] }) {
  const path = item.image_path ?? item.sentence?.image_path;
  if (path) return <MediaImage path={path} alt="" className="mx-auto size-44 bg-white" />;
  if (!item.sentence?.emoji) return null;
  return <p aria-hidden className="text-center text-7xl">{item.sentence.emoji}</p>;
}
