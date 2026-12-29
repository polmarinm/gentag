"use client";

import { ArrowLeft, ArrowRight, AudioLines, Check, Clapperboard, LoaderCircle, Snail, Volume2, X, type LucideIcon } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Read } from "@/components/Read";
import ClipView from "@/components/ClipView";
import { MediaImage } from "@/components/ui";
import { textDir } from "@/lib/languages";
import { useApp } from "@/components/AppShell";
import { chime } from "@/lib/chimes";
import { useT, type Key } from "@/lib/i18n";
import { useRoomAboveKeyboard } from "@/lib/keyboard";
import { hasSound, inClip } from "@/lib/texts";
import type { Fixed } from "@/lib/ready";
import type { Item, Sentence, TextWithSentences } from "@/lib/types";
import { lettersOf } from "@/lib/words";
import type { Player } from "../text/useSentencePlayer";

export type ExerciseProps = {
  text: TextWithSentences;
  sentences: Sentence[];
  /** Which sentence it is about. */
  s: number;
  items: Item[];
  player: Player;
  /** Goes on. `right` says whether it was right the first time. */
  onNext: (right: boolean) => void;
  /** Puts right what is written, in a text of yours. */
  onFix?: (now: Fixed) => Promise<void>;
};

/** A screen that stays still under the finger, and makes room for the keyboard. */
export function StillScreen({ children }: { children: React.ReactNode }) {
  const room = useRoomAboveKeyboard();
  return (
    <div data-still data-keyboard={room ? "" : undefined} style={room ? { ...room, bottom: "auto" } : undefined}
      className="group/still fixed inset-0 z-30 mx-auto flex max-w-lg touch-none flex-col overflow-hidden overscroll-none bg-background px-4 pt-[env(safe-area-inset-top)]">
      {children}
    </div>
  );
}

type Move = (() => void) | null;
/** What the two arrows under the big button do on this card. Null: not now. */
export const Moves = createContext<{ back: Move; skip: Move } | null>(null);

/** How much is left, and the way out. Full on the last card: there is nothing after it. */
export function SessionTop({ look, share, onClose }: {
  look: { icon: LucideIcon; label: Key; color: string; bg: string };
  share: number;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <header className="flex h-14 shrink-0 items-center gap-3">
      <span title={t(look.label)} className={look.color}><look.icon className="size-7" strokeWidth={2.6} aria-label={t(look.label)} /></span>
      <div role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} className="h-4 flex-1 overflow-hidden rounded-full bg-border">
        <div className={`h-full rounded-full transition-[width] duration-500 ${look.bg}`} style={{ width: `${Math.max(4, share * 100)}%` }} />
      </div>
      <button className="btn btn-ghost btn-icon -me-2" onClick={onClose} aria-label={t("close")}><X className="size-7" strokeWidth={2.6} /></button>
    </header>
  );
}

/**
 * The middle of the screen, with what to do always at the top. It stays still
 * under the finger, unless there is more in it than fits.
 */
export function Stage({ ask, onClick, children }: { ask?: Key; onClick?: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = new ResizeObserver(() => {
      setTall(el.scrollHeight > el.clientHeight + 1);
      // Whatever is being written stays in sight.
      const at = document.activeElement;
      if (!(at instanceof HTMLTextAreaElement) || !el.contains(at)) return;
      const under = at.getBoundingClientRect().bottom + 8 - el.getBoundingClientRect().bottom;
      if (under > 0) el.scrollTop += under;
    });
    look.observe(el);
    for (const child of el.children) look.observe(child);
    return () => look.disconnect();
  });
  return (
    <>
      {ask && <Ask label={ask} />}
      <div ref={box} onClick={onClick}
        className={`-mx-4 flex min-h-0 flex-1 flex-col justify-center-safe gap-5 px-4 py-3 *:shrink-0 [@media(max-height:700px)]:gap-3 group-data-[keyboard]/still:gap-3 group-data-[keyboard]/still:py-1 ${tall ? "touch-pan-y overflow-y-auto overscroll-contain" : "overflow-hidden"}`}>
        {children}
      </div>
    </>
  );
}

/** What to do, in a few words and always in the same place. */
function Ask({ label }: { label: Key }) {
  const t = useT();
  return <h1 className="shrink-0 pt-2 text-center text-2xl font-black group-data-[keyboard]/still:hidden">{t(label)}</h1>;
}

/** The picture of a sentence, or its emoji. With `watch`, if it comes from a clip, the clip itself. */
export function Cue({ sentence, size = "big", watch }: { sentence: Sentence; size?: "big" | "small"; watch?: Pick<ExerciseProps, "s" | "player"> }) {
  const big = size === "big";
  if (watch?.player.film && inClip(sentence))
    return <ClipView still={sentence.image_path} tall={big ? "38dvh" : "26dvh"} playing={watch.player.playing === watch.s && !watch.player.clear} onPlay={() => void watch.player.play(watch.s)} />;
  // Knowing a scene again takes all of it, not a square.
  if (sentence.image_path && inClip(sentence))
    return <MediaImage path={sentence.image_path} alt="" className={`mx-auto max-w-full ${big ? "h-[38dvh] min-h-28 shrink!" : "h-32 group-data-[keyboard]/still:h-20"}`} />;
  // The big one gives way when there is little room.
  if (sentence.image_path)
    return <MediaImage path={sentence.image_path} alt="" className={`mx-auto bg-white ${big ? "aspect-square h-80 min-h-28 max-w-full shrink!" : "size-32 group-data-[keyboard]/still:size-20"}`} />;
  if (!sentence.emoji) return null;
  return (
    <div aria-hidden className={`mx-auto flex items-center justify-center shrink-0 rounded-3xl bg-accent-soft ${big ? "size-44 text-8xl" : "size-24 text-5xl group-data-[keyboard]/still:size-16 group-data-[keyboard]/still:text-4xl"}`}>
      {sentence.emoji}
    </div>
  );
}

const SLOW = 0.65;
/** With the keyboard out, the drawing is enough. */
const WITH_ROOM = "group-data-[keyboard]/still:hidden";

/** The clip and how to hear it, one under the other. With the keyboard out there is little room, and they go side by side. */
export function Watch({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-44 shrink! flex-col justify-center gap-5 group-data-[keyboard]/still:min-h-20 group-data-[keyboard]/still:flex-row group-data-[keyboard]/still:items-center group-data-[keyboard]/still:gap-2 [@media(max-height:700px)]:gap-3">
      {children}
    </div>
  );
}

/** Hear it, and hear it slowly. What comes from a clip, as it was recorded or in a clear voice. */
export function Speakers({ s, sentences, player, big = false }: Pick<ExerciseProps, "s" | "sentences" | "player"> & { big?: boolean }) {
  const t = useT();
  /** Slowly is the same one you have just heard. */
  const [clear, setClear] = useState(false);
  if (!hasSound(sentences[s])) return null;
  const on = player.playing === s;
  const say = (pace: number, voice = clear) => {
    setClear(voice);
    void player.play(s, s, { pace, clear: voice });
  };
  if (inClip(sentences[s]))
    return (
      <div className="flex shrink-0 items-stretch justify-center gap-2 whitespace-nowrap">
        <button className="btn btn-primary min-h-14 px-4" onClick={() => say(1, false)} aria-label={t("clip.original")}>
          {player.film ? <Clapperboard className={`size-6 ${on && !player.clear ? "animate-pulse" : ""}`} /> : <AudioLines className={`size-6 ${on && !player.clear ? "animate-pulse" : ""}`} />}
          <span className={WITH_ROOM}>{t("clip.original")}</span>
        </button>
        <button className="btn min-h-14 px-4" onClick={() => say(1, true)} disabled={player.waiting === s} aria-label={t("clip.clear")}>
          {player.waiting === s ? <LoaderCircle className="size-6 animate-spin" /> : <Volume2 className={`size-6 text-accent ${on && player.clear ? "animate-pulse" : ""}`} />}
          <span className={WITH_ROOM}>{t("clip.clear")}</span>
        </button>
        <button className="btn min-h-14 w-12 px-0" onClick={() => say(SLOW)} aria-label={t("listenSlowly")}><Snail className="size-6" /></button>
      </div>
    );
  return (
    <div className="flex items-center justify-center gap-3">
      <button className={`btn btn-primary ${big ? "h-24 w-24 rounded-[2rem] px-0" : "h-14 w-14 px-0"}`} onClick={() => say(1)} aria-label={t("listen")}>
        <Volume2 className={`${big ? "size-12" : "size-7"} ${on ? "animate-pulse" : ""}`} />
      </button>
      <button className={`btn px-0 ${big ? "h-14 w-14" : "h-11 w-11"}`} onClick={() => say(SLOW)} aria-label={t("listenSlowly")}>
        <Snail className="size-6" />
      </button>
    </div>
  );
}

/** What an exercise is about and how to hear it: side by side or, if there is a clip to watch, one under the other. */
export function CueAndSound({ s, sentences, player }: Pick<ExerciseProps, "s" | "sentences" | "player">) {
  const cue = <Cue sentence={sentences[s]} size="small" watch={{ s, player }} />;
  const sound = <Speakers s={s} sentences={sentences} player={player} />;
  if (player.film && inClip(sentences[s])) return <Watch>{cue}{sound}</Watch>;
  // The picture centres itself: in its own box, the group stays together.
  return <div className="flex items-center justify-center gap-4"><div className="shrink-0">{cue}</div>{sound}</div>;
}

/** A small loudspeaker for where a sentence is only written: whatever can be read can also be heard. */
export function Hear({ s, sentences, player }: Pick<ExerciseProps, "s" | "sentences" | "player">) {
  const t = useT();
  if (!hasSound(sentences[s])) return null;
  return (
    <button type="button" className="btn h-auto min-h-14 w-14 shrink-0 px-0 text-accent" onClick={() => void player.play(s).catch(() => {})} aria-label={`${t("listen")}: ${sentences[s].content}`}>
      <Volume2 className={`size-7 ${player.playing === s ? "animate-pulse" : ""}`} />
    </button>
  );
}

/** Its picture stands for it; a lone letter has none, and is the picture itself. */
export const isLetter = (s: Sentence) => !s.image_path && !s.emoji && lettersOf(s.content).length < 3;

/** The sentence in the language you are learning. */
export function Target({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const { langs } = useApp();
  return <p lang={langs.targetCode} dir={textDir(langs.targetCode)} className={`text-center text-3xl font-black leading-tight ${className}`}>{children}</p>;
}

/** `big`: how a letter sounds, which is all there is to know about it. */
export function Meaning({ children, big = false }: { children: React.ReactNode; big?: boolean }) {
  const { langs } = useApp();
  return <p lang={langs.baseCode} dir="auto" className={`text-center font-bold ${big ? "text-4xl text-accent" : "text-lg text-muted"}`}>{children}</p>;
}

/** One of the two arrows at the bottom, where the thumb is. */
export function Arrow({ icon: Icon, label, onClick }: { icon: LucideIcon; label: Key; onClick: Move }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick ?? undefined} disabled={!onClick}
      className="flex h-20 flex-col items-center justify-center gap-0.5 rounded-2xl text-base font-extrabold transition active:translate-y-0.5 disabled:opacity-30">
      <Icon className="size-10 text-muted" strokeWidth={2.4} aria-hidden /> {t(label)}
    </button>
  );
}

/**
 * The big button at the bottom, always in the same place, with the arrows under
 * it. With `tone` it also says how it went, in colour, with a sign and with the
 * answer. Enter presses it. `aside` takes the place of the arrow on the right.
 */
export function Footer({ tone, seen = !!tone, label = "continue", onClick, disabled = false, note, hear, aside, children }: {
  tone?: "right" | "close" | "wrong";
  /** The answer is in sight: too late to leave it for later. */
  seen?: boolean;
  label?: Key;
  onClick?: () => void;
  disabled?: boolean;
  note?: React.ReactNode;
  /** To hear the answer again. */
  hear?: React.ReactNode;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const t = useT();
  const moves = useContext(Moves);
  const { back, skip } = moves ?? { back: null, skip: null };
  useEffect(() => {
    if (!onClick || disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || (e.target as HTMLElement)?.closest("button, a, input")) return;
      e.preventDefault();
      onClick();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClick, disabled]);
  // Once answered, the keyboard is ready to go on.
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (tone) button.current?.focus({ preventScroll: true });
  }, [tone]);
  // Once: coming back to look at it is not getting it right again.
  const rung = useRef(false);
  useEffect(() => {
    if (!tone || rung.current) return;
    rung.current = true;
    chime(tone === "wrong" ? "wrong" : "right");
  }, [tone]);
  const bad = tone === "wrong";
  return (
    <div className={`-mx-4 shrink-0 space-y-3 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-3 group-data-[keyboard]/still:pb-3 ${tone ? `animate-pop rounded-t-3xl ${bad ? "bg-danger-soft" : "bg-accent-soft"}` : ""}`}>
      {tone && (
        <div role="status" className={`flex items-center gap-3 ${bad ? "text-danger" : "text-accent"}`}>
          <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${bad ? "bg-danger" : "bg-accent"}`}>
            {bad ? <X className="size-6 text-surface" strokeWidth={3.5} /> : <Check className="size-6 text-surface" strokeWidth={3.5} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-black">{t(tone === "right" ? "right" : tone === "close" ? "close.one" : "wrong")}</p>
            {note && <div className="text-foreground">{note}</div>}
          </div>
          {hear}
        </div>
      )}
      {children}
      {onClick && (
        <button ref={button} className={`btn btn-primary btn-big outline-none ${bad ? "border-danger bg-danger" : ""}`} onClick={onClick} disabled={disabled}>
          {t(label)}
        </button>
      )}
      {/* With the keyboard open, what matters is the box you are writing in. */}
      <div className={`grid grid-cols-2 gap-3 group-data-[keyboard]/still:hidden ${moves || aside ? "" : "invisible"}`}>
        <Arrow icon={ArrowLeft} label="previous" onClick={back} />
        {aside ?? <Arrow icon={ArrowRight} label="skip" onClick={seen ? null : skip} />}
      </div>
    </div>
  );
}

/** The right answer and what it means. */
export function Answer({ sentence }: { sentence: Sentence }) {
  const { langs } = useApp();
  return (
    <>
      <p lang={langs.targetCode} dir={textDir(langs.targetCode)} className="font-extrabold"><Read {...sentence} meaning={sentence.translation} /></p>
      {sentence.translation && <p lang={langs.baseCode} dir="auto" className="text-sm">{sentence.translation}</p>}
    </>
  );
}
