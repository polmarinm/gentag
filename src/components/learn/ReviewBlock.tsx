"use client";

import { Check, Eye, Lightbulb, Pencil, RotateCcw, Undo2, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import ItemEditor from "@/components/ItemEditor";
import { AudioButton, MediaImage, Sheet, WhyButton } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { usePractice } from "@/lib/practice";
import { prepare } from "@/lib/sound";
import { isLeech, previewIntervals, Rating, submitReview, undoReview, type Grade, type QueueCard } from "@/lib/srs";
import type { Item } from "@/lib/types";
import { Footer, Meaning, Target } from "./parts";

/** "Hard" still works from the keyboard (2), but three buttons are enough. */
const KEYS: Record<string, Grade> = { 1: Rating.Again, 2: Rating.Hard, 3: Rating.Good, 4: Rating.Easy };

/** Learning cards due within this window come back in the same session. */
const LEARN_AHEAD_MS = 20 * 60 * 1000;
/** The second half of a double tap lands on whatever has just appeared. */
const DOUBLE_TAP_MS = 350;

export default function ReviewBlock({ cards, onProgress, onDone }: {
  cards: QueueCard[];
  onProgress: (done: number, total: number) => void;
  onDone: () => void;
}) {
  const t = useT();
  const { settings } = useApp();
  const { note } = usePractice("review");
  const [queue, setQueue] = useState(cards);
  // Belongs to one showing of one card, so it resets by itself.
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [answers, setAnswers] = useState<{ reviewId: string; card: QueueCard; grade: Grade }[]>([]);
  const shownAt = useRef(0);
  const changedAt = useRef(0);
  const answered = useRef<string | null>(null);

  const card = queue[0] as QueueCard | undefined;
  const showing = card ? `${card.id}:${card.reps}:${answers.length}` : null;
  const revealed = !!showing && revealedFor === showing;

  useEffect(() => {
    shownAt.current = Date.now();
    changedAt.current = Date.now();
  }, [showing]);
  useEffect(() => onProgress(answers.length, answers.length + queue.length), [answers.length, queue.length, onProgress]);
  useEffect(() => prepare(queue.slice(0, 3).map((c) => c.item.audio_path)), [queue]);
  useEffect(() => {
    const ratings: Record<number, number> = {};
    for (const a of answers) ratings[a.grade] = (ratings[a.grade] ?? 0) + 1;
    note({ reviews: answers.length, ratings });
  }, [answers, note]);

  const reveal = useCallback(() => {
    if (!showing || Date.now() - changedAt.current < DOUBLE_TAP_MS) return;
    changedAt.current = Date.now();
    setRevealedFor(showing);
  }, [showing]);

  const grade = useCallback(
    (g: Grade) => {
      // One answer per showing, however many taps arrive.
      if (!card || !revealed || answered.current === showing || Date.now() - changedAt.current < DOUBLE_TAP_MS) return;
      answered.current = showing;
      const { reviewId, next } = submitReview(card, g, Date.now() - shownAt.current, settings);
      setAnswers((a) => [...a, { reviewId, card, grade: g }]);
      const rest = queue.slice(1);
      const soon = new Date(next.due).getTime() - Date.now() < LEARN_AHEAD_MS;
      const left = soon ? [...rest, { ...next, item: card.item }] : rest;
      if (left.length) setQueue(left);
      else onDone();
    },
    [card, revealed, showing, settings, queue, onDone],
  );

  function undo() {
    const last = answers.at(-1);
    if (!last) return;
    undoReview(last.reviewId);
    answered.current = null;
    setAnswers((a) => a.slice(0, -1));
    setQueue((q) => [last.card, ...q.filter((c) => c.id !== last.card.id)]);
  }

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

  if (!card) return null;
  const { item } = card;
  const production = card.direction === "production";
  const intervals = previewIntervals(card);
  const leech = isLeech(card);
  const mnemonics = !item.mnemonic && settings.mnemonicMode !== "off";
  // Always there if you want it; asked for when the card keeps slipping.
  const askMnemonic = mnemonics && (leech || settings.mnemonicMode === "full");
  const setItem = (i: Item) => setQueue((q) => q.map((c) => (c.item_id === i.id ? { ...c, item: { ...c.item, ...i } } : c)));
  const picture = <Picture item={item} />;

  return (
    <>
      <div className="flex min-h-11 items-center justify-between">
        {answers.length > 0 ? (
          <button className="btn btn-ghost btn-icon" onClick={undo} aria-label={t("undo")}><Undo2 className="size-6" /></button>
        ) : <span className="w-11" />}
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
            {revealed && <div className="animate-pop"><Target>{item.target}</Target></div>}
          </>
        ) : (
          <>
            <Target className="text-4xl">{item.target}</Target>
            {revealed && <div className="animate-pop space-y-4">{picture}<Meaning>{item.meaning}</Meaning></div>}
          </>
        )}
        {(revealed || !production) && (
          <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
            <AudioButton key={`${showing}:${production}`} path={item.audio_path} autoPlay big />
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
            <GradeButton icon={RotateCcw} label="grade.again" when={intervals[Rating.Again]} onClick={() => grade(Rating.Again)} className="text-danger" />
            <GradeButton icon={Check} label="grade.good" when={intervals[Rating.Good]} onClick={() => grade(Rating.Good)} className="btn-primary" />
            <GradeButton icon={Zap} label="grade.easy" when={intervals[Rating.Easy]} onClick={() => grade(Rating.Easy)} />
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

function GradeButton({ icon: Icon, label, when, onClick, className = "" }: {
  icon: typeof Check; label: Key; when: string; onClick: () => void; className?: string;
}) {
  const t = useT();
  return (
    <button className={`btn min-h-16 flex-col gap-0 px-1 ${className}`} onClick={onClick}>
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
