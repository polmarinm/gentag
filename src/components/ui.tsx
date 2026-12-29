"use client";

import { ArrowLeft, CircleHelp, RotateCcw, Volume2, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { explainWhy } from "@/lib/ai";
import { accept, type DiffToken } from "@/lib/diff";
import { tr, useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { mediaUrl } from "@/lib/media";
import { notify } from "@/lib/notice";
import { playTake } from "@/lib/sound";
import type { Item } from "@/lib/types";
import { nextTake, soundsOf, type Line } from "@/lib/voices";
import { glueOf } from "@/lib/words";
import { useApp } from "./AppShell";

/** For boxes in the language you are learning: a phone that "corrects" Danish into Spanish ruins every word. */
export const NATIVE = { autoCorrect: "off", autoCapitalize: "off", autoComplete: "off", spellCheck: false } as const;

/** Resolves a private storage path into a signed URL. */
export function useMediaUrl(path: string | null | undefined) {
  // Keyed by path, so a stale URL is never shown for a new path.
  const [resolved, setResolved] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    let alive = true;
    if (path)
      mediaUrl(path)
        .then((url) => alive && setResolved({ path, url }))
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [path]);
  return resolved && resolved.path === path ? resolved.url : null;
}

/** A loudspeaker for a card, that says it by itself if `autoPlay`. With two voices, each time it is the other one. `line`: where it comes from, if it is a clip. */
export function AudioButton({ of: said, line = null, autoPlay = false, big = false }: { of: Pick<Item, "target" | "audio_path" | "audio_path_2">; line?: Line | null; autoPlay?: boolean; big?: boolean }) {
  const t = useT();
  const { settings: { voices }, langs } = useApp();
  const [on, setOn] = useState(false);
  const alive = useRef(true);
  const sounds = soundsOf(said, line, langs.targetCode, voices);
  const latest = useRef(sounds);
  useEffect(() => void (latest.current = sounds));
  const play = useCallback(() => {
    const take = nextTake(latest.current);
    if (!take) return;
    setOn(true);
    playTake(take).catch(() => notify(tr("err.sound"))).finally(() => alive.current && setOn(false));
  }, []);
  useEffect(() => {
    alive.current = true;
    if (autoPlay) play();
    return () => {
      alive.current = false;
    };
  }, [autoPlay, play]);
  if (!sounds.length) return null;
  return (
    <button type="button" aria-label={t("listen")} onClick={play}
      className={`btn btn-icon ${big ? "btn-primary h-20 w-20 rounded-3xl" : on ? "text-accent" : ""}`}>
      <Volume2 className={`${big ? "size-10" : "size-6"} ${on ? "animate-pulse" : ""}`} />
    </button>
  );
}

/** `lazy` for long lists: each picture waits until it is about to be seen. */
export function MediaImage({ path, alt, className = "", lazy = false }: { path: string | null | undefined; alt: string; className?: string; lazy?: boolean }) {
  const url = useMediaUrl(path);
  if (!path) return null;
  if (!url) return <div className={`animate-pulse rounded-2xl bg-foreground/5 ${className}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img loading={lazy ? "lazy" : undefined} src={url} alt={alt} className={`rounded-2xl object-cover ${className}`} />;
}

/** Goes inside a label, which is what is pressed. It opens the phone's own chooser. */
export function FileInput({ accept, onFile, disabled }: { accept: string; onFile: (file: File) => void; disabled?: boolean }) {
  return (
    <input type="file" className="sr-only" accept={accept} disabled={disabled}
      onChange={(e) => {
        const file = e.target.files?.[0];
        // The same one can be chosen again.
        e.target.value = "";
        if (file) onFile(file);
      }} />
  );
}

/** Microphone recorder. */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  /** Leaving the card, or the page, lets go of the microphone and of what was half said. */
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    const letGo = () => rec.current?.state === "recording" && rec.current.stop();
    // Another app, or the phone in the pocket: nobody expects to be still recorded.
    const away = () => document.hidden && letGo();
    document.addEventListener("visibilitychange", away);
    return () => {
      here.current = false;
      document.removeEventListener("visibilitychange", away);
      letGo();
    };
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setBlob(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!here.current) return stream.getTracks().forEach((t) => t.stop());
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (here.current) setBlob(new Blob(chunks, { type: r.mimeType || "audio/webm" }));
        setRecording(false);
      };
      rec.current = r;
      r.start();
      setRecording(true);
    } catch (e) {
      setError((e as Error)?.name === "NotAllowedError" ? tr("err.micDenied") : tr("err.mic"));
    }
  }, []);

  const stop = useCallback(() => rec.current?.state === "recording" && rec.current.stop(), []);
  const reset = useCallback(() => setBlob(null), []);
  return { recording, blob, error, start, stop, reset };
}

export function BlobAudio({ blob }: { blob: Blob | null }) {
  const [entry, setEntry] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setEntry({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  if (!blob || entry?.blob !== blob) return null;
  return <audio controls src={entry.url} className="h-9 w-full max-w-sm" />;
}

/** What was said against what it should be. The ear can fail too: tapping a word says it was right. */
export function DiffView({ tokens, onAccept }: { tokens: DiffToken[]; onAccept?: (tokens: DiffToken[]) => void }) {
  const { langs } = useApp();
  const glue = glueOf(langs.targetCode);
  return (
    <p lang={langs.targetCode} dir={textDir(langs.targetCode)} className="leading-9">
      {tokens.map((x, i) => {
        if (x.status === "ok") return <span key={i}>{x.word}{glue}</span>;
        const look = x.status === "missing" ? "bg-danger/15 text-danger underline decoration-dotted" : "bg-warn/15 text-warn line-through";
        return onAccept ? (
          <button key={i} type="button" className={`me-1 rounded px-1 ${look}`} onClick={() => onAccept(accept(tokens, i))}>{x.word}</button>
        ) : (
          <span key={i} className={`me-1 rounded px-1 ${look}`}>{x.word}</span>
        );
      })}
    </p>
  );
}

/** "Why?" — on-demand explanation of a chunk's structure. */
export function WhyButton({ chunk, context }: { chunk: string; context?: string | null }) {
  const { settings, langs } = useApp();
  const t = useT();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (text) return <div className="whitespace-pre-wrap rounded-2xl bg-accent-soft p-4 text-start text-base">{text}</div>;
  return (
    <div>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            setText(await explainWhy(settings.models.chat, chunk, context ?? null, langs));
          } catch (e) {
            setErr(errText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <CircleHelp className="size-5" /> {busy ? t("thinking") : t("why")}
      </button>
      {err && <ErrorNote message={err} />}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  const t = useT();
  if (!message) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-bold text-danger">
      <p className="min-w-0 flex-1">{message}</p>
      {onRetry && <button type="button" className="btn" onClick={onRetry}><RotateCcw className="size-4" /> {t("retry")}</button>}
    </div>
  );
}

/** Three dots while something loads. */
export function Loading({ label }: { label?: string | null }) {
  const t = useT();
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-16 text-muted">
      <span className="flex gap-2" aria-hidden>
        {[0, 1, 2].map((i) => <span key={i} className="size-3 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${i * 0.12}s` }} />)}
      </span>
      {label === undefined ? <span className="sr-only">{t("loading")}</span> : <span className="text-sm font-bold">{label}</span>}
    </div>
  );
}

/**
 * The title goes on top. What you tap goes in the lower corners, where the thumb
 * is: the way back on one side and, on the other, `action`. `main`: the one thing
 * most people come for, big and between the two.
 */
export function TopBar({ title, back, action, main, children }: { title: string; back?: string; action?: React.ReactNode; main?: React.ReactNode; children?: React.ReactNode }) {
  const t = useT();
  return (
    <>
      <header className="flex min-h-11 items-center gap-2">
        <h1 className="h1 min-w-0 flex-1 truncate">{title}</h1>
        {children}
      </header>
      {(back || action || main) && (
        <div data-corners className={`pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 m-0! ${main ? "bg-gradient-to-t from-background via-background/90 to-transparent pt-8" : ""}`}>
          <div className={`mx-auto flex max-w-lg justify-between gap-2 px-4 pb-3 *:pointer-events-auto ${main ? "items-center" : "items-end"}`}>
            {back ? <Link href={back} aria-label={t("back")} className={`btn btn-corner ${main ? "px-0" : "pe-5"}`}><ArrowLeft className="size-7" strokeWidth={2.6} /> {!main && t("back")}</Link> : !main && <span />}
            {main}
            {action}
          </div>
        </div>
      )}
    </>
  );
}

/** Slides up from below, over whatever you were doing. `plain`: what is inside already has a way out. */
export function Sheet({ onClose, plain = false, children }: { onClose: () => void; plain?: boolean; children: React.ReactNode }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Straight in the page: inside a header that floats, the bar at the bottom would cover it.
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50" onClick={onClose}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-lg animate-pop flex-col rounded-t-3xl bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))] text-start">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 pt-6">{children}</div>
        {!plain && <div className="px-4"><button className="btn btn-ghost btn-big" onClick={onClose}><X className="size-6" strokeWidth={2.6} /> {t("close")}</button></div>}
      </div>
    </div>,
    document.body,
  );
}

/** On or off, the whole row. */
export function Switch({ on, label, icon: Icon, onChange }: { on: boolean; label: string; icon?: LucideIcon; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="btn btn-big justify-start text-base" onClick={() => onChange(!on)}>
      {Icon && <Icon className={`size-6 shrink-0 ${on ? "text-accent" : "text-muted"}`} aria-hidden />}
      <span className="flex-1 text-start leading-tight">{label}</span>
      <span className={`flex h-8 w-14 shrink-0 rounded-full p-1 transition ${on ? "justify-end bg-accent" : "bg-border"}`}><span className="size-6 rounded-full bg-white shadow" /></span>
    </button>
  );
}

/** What went wrong, in words anyone can act on. */
export function errText(e: unknown) {
  const text = e instanceof Error ? e.message : String((e as { message?: string } | null)?.message ?? e);
  // Each browser has its own words for "no connection".
  if (/load failed|failed to fetch|networkerror|network request failed|connection was lost|timed out|timeout|aborted/i.test(text))
    return tr("err.offline");
  return text;
}
