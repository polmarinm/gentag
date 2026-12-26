"use client";

import { Check, Snail, Volume2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { MediaImage } from "@/components/ui";
import { textDir } from "@/lib/languages";
import { useApp } from "@/components/AppShell";
import { useT, type Key } from "@/lib/i18n";
import { hasSound } from "@/lib/texts";
import type { Item, Sentence } from "@/lib/types";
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

/** The sentence in the language you are learning. */
export function Target({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const { langs } = useApp();
  return <p lang={langs.targetCode} dir={textDir(langs.targetCode)} className={`text-center text-3xl font-black leading-tight ${className}`}>{children}</p>;
}

export function Meaning({ children }: { children: React.ReactNode }) {
  const { langs } = useApp();
  return <p lang={langs.baseCode} dir="auto" className="text-center text-lg font-bold text-muted">{children}</p>;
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
      <p lang={langs.targetCode} dir={textDir(langs.targetCode)} className="font-extrabold">{sentence.content}</p>
      {sentence.translation && <p lang={langs.baseCode} dir="auto" className="text-sm">{sentence.translation}</p>}
    </>
  );
}
