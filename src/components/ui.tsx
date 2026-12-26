"use client";

import { ArrowLeft, CircleHelp, RotateCcw, Volume2, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { explainWhy } from "@/lib/ai";
import type { DiffToken } from "@/lib/diff";
import { tr, useT } from "@/lib/i18n";
import { mediaUrl } from "@/lib/media";
import { getApiKey } from "@/lib/openrouter";
import { playClip } from "@/lib/sound";
import { useApp } from "./AppShell";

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

/** A loudspeaker that says something. Says it by itself if `autoPlay`. */
export function AudioButton({
  path,
  autoPlay = false,
  big = false,
  rate = 1,
  icon: Icon = Volume2,
  label,
}: {
  path: string | null | undefined;
  autoPlay?: boolean;
  big?: boolean;
  rate?: number;
  icon?: LucideIcon;
  label?: string;
}) {
  const t = useT();
  const [on, setOn] = useState(false);
  const alive = useRef(true);
  const play = useCallback(() => {
    if (!path) return;
    setOn(true);
    playClip(path, rate).catch(() => {}).finally(() => alive.current && setOn(false));
  }, [path, rate]);
  useEffect(() => {
    alive.current = true;
    if (autoPlay) play();
    return () => {
      alive.current = false;
    };
  }, [autoPlay, play]);
  if (!path) return null;
  return (
    <button type="button" aria-label={label ?? t("listen")} onClick={play}
      className={`btn btn-icon ${big ? "btn-primary h-20 w-20 rounded-3xl" : on ? "text-accent" : ""}`}>
      <Icon className={`${big ? "size-10" : "size-6"} ${on ? "animate-pulse" : ""}`} />
    </button>
  );
}

export function MediaImage({ path, alt, className = "" }: { path: string | null | undefined; alt: string; className?: string }) {
  const url = useMediaUrl(path);
  if (!path) return null;
  if (!url) return <div className={`animate-pulse rounded-2xl bg-foreground/5 ${className}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={`rounded-2xl object-cover ${className}`} />;
}

/** Microphone recorder. */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);

  const start = useCallback(async () => {
    setError(null);
    setBlob(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setBlob(new Blob(chunks, { type: r.mimeType || "audio/webm" }));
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

export function DiffView({ tokens }: { tokens: DiffToken[] }) {
  return (
    <p className="leading-8">
      {tokens.map((t, i) => (
        <span
          key={i}
          className={
            t.status === "ok"
              ? ""
              : t.status === "missing"
                ? "rounded bg-danger/15 px-0.5 text-danger underline decoration-dotted"
                : "rounded bg-warn/15 px-0.5 text-warn line-through"
          }
                  >
          {t.word}{" "}
        </span>
      ))}
    </p>
  );
}

/** "Why?" — on-demand explanation of a chunk's structure. Only for those who have an AI to ask. */
export function WhyButton({ chunk, context }: { chunk: string; context?: string | null }) {
  const { settings, langs } = useApp();
  const t = useT();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!getApiKey()) return null;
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

/** Top of the inner screens: a way back, a title and maybe something else. */
export function TopBar({ title, back, children }: { title: string; back?: string; children?: React.ReactNode }) {
  const t = useT();
  return (
    <header className="flex min-h-11 items-center gap-2">
      {back && <Link href={back} className="btn btn-ghost btn-icon -ms-2" aria-label={t("back")}><ArrowLeft className="size-6" /></Link>}
      <h1 className="h1 min-w-0 flex-1 truncate">{title}</h1>
      {children}
    </header>
  );
}

/** Slides up from below, over whatever you were doing. */
export function Sheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50" onClick={onClose}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        className="max-h-[88dvh] w-full max-w-lg animate-pop overflow-y-auto rounded-t-3xl bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-start">
        <div className="mb-2 flex justify-end">
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label={t("close")}><X className="size-6" /></button>
        </div>
        {children}
      </div>
    </div>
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
