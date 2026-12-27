"use client";

import { ArrowLeft, Check, Snail, Volume2, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { Read } from "@/components/Read";
import { MediaImage } from "@/components/ui";
import { textDir } from "@/lib/languages";
import { useApp } from "@/components/AppShell";
import { chime } from "@/lib/chimes";
import { useT, type Key } from "@/lib/i18n";
import { hasSound } from "@/lib/texts";
import type { Item, Sentence } from "@/lib/types";
import { lettersOf } from "@/lib/words";
import type { useSentencePlayer } from "../text/useSentencePlayer";

export type ExerciseProps = {
  sentences: Sentence[];
  /** Which sentence it is about. */
  s: number;
  items: Item[];
  player: ReturnType<typeof useSentencePlayer>;
  /** Goes on. `right` says whether it was right the first time. */
  onNext: (right: boolean) => void;
};

/** Draws the top of the session. A block says how to go back within itself, if it can. */
export type Top = (back: (() => void) | null) => React.ReactNode;

/** Back to the previous card on the left, how much is left, and out on the right. */
export function SessionTop({ look, share, onBack, onClose }: {
  look: { icon: LucideIcon; label: Key; color: string; bg: string };
  share: number;
  onBack: (() => void) | null;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <header className="flex h-14 items-center gap-2">
      <button className="btn btn-ghost btn-icon -ms-2 disabled:opacity-25" onClick={onBack ?? undefined} disabled={!onBack} aria-label={t("previous")}>
        <ArrowLeft className="size-7" strokeWidth={2.6} />
      </button>
      <span title={t(look.label)} className={look.color}><look.icon className="size-7" strokeWidth={2.6} aria-label={t(look.label)} /></span>
      <div role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} className="ms-1 h-4 flex-1 overflow-hidden rounded-full bg-border">
        <div className={`h-full rounded-full transition-[width] duration-500 ${look.bg}`} style={{ width: `${Math.max(4, share * 100)}%` }} />
      </div>
      <button className="btn btn-ghost btn-icon -me-2" onClick={onClose} aria-label={t("close")}><X className="size-7" strokeWidth={2.6} /></button>
    </header>
  );
}

/** What to do, in a few words and always in the same place. */
export function Ask({ label }: { label: Key }) {
  const t = useT();
  return <h1 className="text-center text-xl font-black">{t(label)}</h1>;
}

/** The picture of a sentence, or its emoji. */
export function Cue({ sentence, size = "big" }: { sentence: Sentence; size?: "big" | "small" }) {
  const big = size === "big";
  if (sentence.image_path)
    return <MediaImage path={sentence.image_path} alt="" className={`mx-auto bg-white ${big ? "aspect-square w-full max-w-[min(20rem,38dvh)]" : "size-32"}`} />;
  if (!sentence.emoji) return null;
  return (
    <div aria-hidden className={`mx-auto flex items-center justify-center rounded-3xl bg-accent-soft ${big ? "size-44 text-8xl" : "size-24 text-5xl"}`}>
      {sentence.emoji}
    </div>
  );
}

const SLOW = 0.65;

/** Hear it, and hear it slowly. */
export function Speakers({ s, sentences, player, big = false }: Pick<ExerciseProps, "s" | "sentences" | "player"> & { big?: boolean }) {
  const t = useT();
  if (!hasSound(sentences[s])) return null;
  const on = player.playing === s;
  const say = (pace: number) => void player.play(s, s, pace).catch(() => {});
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

/**
 * The big button at the bottom, always in the same place. With `tone` it also
 * says how it went, in colour, with a sign and with the answer. Enter presses it.
 */
export function Footer({ tone, label = "continue", onClick, disabled = false, note, children }: {
  tone?: "right" | "close" | "wrong";
  label?: Key;
  onClick?: () => void;
  disabled?: boolean;
  note?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const t = useT();
  useEffect(() => {
    if (!onClick || disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || (e.target as HTMLElement)?.closest("button, a")) return;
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
    <div className={`sticky bottom-0 -mx-4 mt-auto space-y-3 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 ${tone ? `animate-pop rounded-t-3xl ${bad ? "bg-danger-soft" : "bg-accent-soft"}` : "bg-background"}`}>
      {tone && (
        <div role="status" className={`flex items-center gap-3 ${bad ? "text-danger" : "text-accent"}`}>
          <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${bad ? "bg-danger" : "bg-accent"}`}>
            {bad ? <X className="size-6 text-surface" strokeWidth={3.5} /> : <Check className="size-6 text-surface" strokeWidth={3.5} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-black">{t(tone === "right" ? "right" : tone === "close" ? "close.one" : "wrong")}</p>
            {note && <div className="text-foreground">{note}</div>}
          </div>
        </div>
      )}
      {children}
      {onClick && (
        <button ref={button} className={`btn btn-primary btn-big outline-none ${bad ? "border-danger bg-danger" : ""}`} onClick={onClick} disabled={disabled}>
          {t(label)}
        </button>
      )}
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
