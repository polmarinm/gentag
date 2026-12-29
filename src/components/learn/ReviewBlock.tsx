"use client";

import { Check, Lightbulb, Pencil, RotateCcw, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import ItemEditor from "@/components/ItemEditor";
import { Read } from "@/components/Read";
import { AudioButton, MediaImage, Sheet, WhyButton } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { language } from "@/lib/languages";
import { answer, cardAt, ended, position, skipped, takenBack, type Line } from "@/lib/line";
import Scene from "@/components/clip/Scene";
import { inClip } from "@/lib/texts";
import { usePractice } from "@/lib/practice";
import { prepare } from "@/lib/sound";
import { isLeech, previewIntervals, Rating, State, submitReview, undoReview, type Grade, type QueueCard } from "@/lib/srs";
import type { Item } from "@/lib/types";
import { lineOf, sentenceSounds, soundsOf } from "@/lib/voices";
import { lettersOf, placeOf, wordsOf } from "@/lib/words";
import { Footer, Meaning, Moves, Stage, Target } from "./parts";

/** "Hard" still works from the keyboard (2), but three buttons are enough. */
const KEYS: Record<string, Grade> = { 1: Rating.Again, 2: Rating.Hard, 3: Rating.Good, 4: Rating.Easy };

/** Learning cards due within this window come back in the same session. */
const LEARN_AHEAD_MS = 20 * 60 * 1000;
/** The second half of a double tap lands on whatever has just appeared. */
const DOUBLE_TAP_MS = 350;

/** A longer sentence is a text, not a card. */
const MAX_WORDS = 14;
/**
 * A word starts alone. Once you have learnt it, what you see is its sentence, with
 * the word marked: you have already studied it, and that is how you will meet it.
 */
function sentenceFront({ item, state, direction }: QueueCard, lang: string) {
  const s = item.sentence;
  if (!s || direction !== "recognition" || state !== State.Review || language(lang).reads || wordsOf(s.content, lang).length > MAX_WORDS) return null;
  const place = placeOf(item.target, s.content, lang);
  return place && { place, s };
}

/**
 * Cards that are due, one after the other. Going back shows an answered card
 * with its answer: the same one again changes nothing, another one replaces it.
 */
export default function ReviewBlock({ cards, onProgress, onDone }: {
  cards: QueueCard[];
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
  useEffect(() => prepare(queue.slice(0, 3).flatMap((c) => {
    const front = sentenceFront(c, langs.targetCode);
    return front ? sentenceSounds(front.s, front.s.text.media_path, settings.voices) : soundsOf(c.item, lineOf(c.item), langs.targetCode, settings.voices);
  })), [queue, settings.voices, langs.targetCode]);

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
  const later = skipped(line);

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
  /** A letter or two of another script: that is the picture. */
  const short = !!language(langs.targetCode).reads && lettersOf(item.target).length < 3;
  const front = sentenceFront(card, langs.targetCode);
  const intervals = previewIntervals(card);
  const leech = isLeech(card);
  const mnemonics = !item.mnemonic && !item.mnemonic_image_path && settings.mnemonicMode !== "off";
  // Always there if you want it; asked for when the card keeps slipping.
  const askMnemonic = mnemonics && (leech || settings.mnemonicMode === "full");
  const setItem = (i: Item) => {
    const edited = (c: QueueCard) => (c.item_id === i.id ? { ...c, item: { ...c.item, ...i } } : c);
    setLine((l) => ({ ...l, queue: l.queue.map(edited), done: l.done.map((d) => ({ ...d, card: edited(d.card) })) }));
  };
  // Its own picture, if you had one made, or else the moment where you met it.
  const scene = !item.image_path && item.sentence && inClip(item.sentence) ? item.sentence : null;
  const picture = scene && revealed ? <Scene line={scene} autoPlay={!production} written={!front} /> : <Picture item={item} />;
  /** On a card you came back to: whether this is what you answered. */
  const given = (g: Grade) => (now?.grade ? now.grade === g : undefined);

  return (
    <Moves value={{ back: at > 0 ? back : null, skip: later && (() => setLine(later)) }}>
      <Stage key={showing} ask={revealed ? "ask.knew" : production ? "ask.howToSay" : front ? "ask.marked" : "ask.hearMeans"} onClick={revealed ? undefined : reveal}>
        {card.state === 0 && <span className="chip mx-auto text-sm">{t("new")}</span>}
        {production ? (
          <>
            {picture}
            <Meaning>{item.meaning}</Meaning>
            {revealed && <div className="animate-pop"><Target className={short ? "text-8xl" : ""}><Read content={item.target} reading={item.reading} meaning={item.meaning} /></Target></div>}
          </>
        ) : front ? (
          <>
            <Target>{front.place[0]}<mark className="rounded-xl bg-accent-soft px-1.5 text-accent">{front.place[1]}</mark>{front.place[2]}</Target>
            {revealed && (
              <div className="animate-pop space-y-1">
                <p lang={langs.baseCode} dir="auto" className="text-center text-2xl font-black text-accent">{item.meaning}</p>
                {front.s.translation && <Meaning>{front.s.translation}</Meaning>}
              </div>
            )}
            {revealed && picture}
          </>
        ) : (
          <>
            <Target className={short ? "text-8xl" : "text-4xl"}>{revealed ? <Read content={item.target} reading={item.reading} meaning={item.meaning} /> : item.target}</Target>
            {revealed && <div className="animate-pop"><Meaning big={short && !item.sentence?.emoji}>{item.meaning}</Meaning></div>}
            {revealed && picture}
          </>
        )}
        {(revealed || !production) && (
          <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
            <AudioButton key={`${showing}:${production}`} of={item} line={lineOf(item)} instead={front ? sentenceSounds(front.s, front.s.text.media_path, settings.voices) : undefined} autoPlay big />
          </div>
        )}
        {revealed && (item.mnemonic || item.mnemonic_image_path) && (
          <div className="rounded-2xl bg-accent-soft p-3 text-center font-bold">
            <Lightbulb className="me-1 inline size-5 text-accent" /> {item.mnemonic}
            <MediaImage path={item.mnemonic_image_path} alt="" className="mx-auto mt-2 size-40" />
          </div>
        )}
        {revealed && askMnemonic && (
          <button className="btn mx-auto" onClick={() => setEditing(true)}><Lightbulb className="size-5 text-recite" /> {t(leech ? "mnemonic.slips" : "mnemonic.add")}</button>
        )}
        {revealed && (
          <div className="flex flex-wrap items-start justify-center text-center">
            <WhyButton key={card.id} chunk={item.target} context={item.context} />
            {mnemonics && !askMnemonic && <button className="btn btn-ghost" onClick={() => setEditing(true)}><Lightbulb className="size-5" /> {t("mnemonic.short")}</button>}
            <button className="btn btn-ghost" onClick={() => setEditing(true)}><Pencil className="size-5" /> {t("edit")}</button>
          </div>
        )}
      </Stage>

      {!revealed ? (
        <Footer>
          <button className="btn btn-primary btn-big" onClick={reveal}>{t("check")}</button>
        </Footer>
      ) : (
        <Footer seen>
          <div className="grid grid-cols-3 gap-2">
            <GradeButton icon={X} label="grade.again" when={intervals[Rating.Again]} onClick={() => grade(Rating.Again)} given={given(Rating.Again)} className="text-danger" />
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
    </Moves>
  );
}

function GradeButton({ icon: Icon, label, when, onClick, given, className = "" }: {
  icon: typeof Check; label: Key; when: string; onClick: () => void; given?: boolean; className?: string;
}) {
  const t = useT();
  return (
    <button className={`btn min-h-17 flex-col gap-0 px-1 ${className} ${given === false ? "opacity-45" : ""}`} onClick={onClick} aria-pressed={given}>
      <span className="flex items-center gap-1.5 text-base"><Icon className="size-5" strokeWidth={3} /> {t(label)}</span>
      <span className="flex items-center gap-1 text-xs font-bold opacity-75"><RotateCcw className="size-3" strokeWidth={3} aria-hidden /> {when}</span>
    </button>
  );
}

/** The card's own picture, whole, or, failing that, the one of the sentence it comes from. */
function Picture({ item }: { item: QueueCard["item"] }) {
  const path = item.image_path ?? item.sentence?.image_path;
  // One you chose or drew says more than a borrowed one: it gives way less when there is little room.
  const size = item.image_path ? "h-44 min-h-36 w-auto max-w-full" : item.sentence && inClip(item.sentence) ? "h-[26dvh] min-h-20 w-auto max-w-full" : "aspect-square h-44 min-h-20";
  if (path) return <MediaImage path={path} alt="" className={`mx-auto shrink! bg-white ${size}`} />;
  if (!item.sentence?.emoji) return null;
  return <p aria-hidden className="text-center text-7xl">{item.sentence.emoji}</p>;
}
