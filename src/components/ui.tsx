"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mediaUrl } from "@/lib/media";
import { explainWhy } from "@/lib/ai";
import type { DiffToken } from "@/lib/diff";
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

export function AudioButton({
  path,
  autoPlay = false,
  label = "▶ Play",
  className = "btn",
}: {
  path: string | null | undefined;
  autoPlay?: boolean;
  label?: string;
  className?: string;
}) {
  const url = useMediaUrl(path);
  const audio = useRef<HTMLAudioElement | null>(null);
  const play = useCallback(() => {
    if (!url) return;
    audio.current?.pause();
    audio.current = new Audio(url);
    void audio.current.play().catch(() => {});
  }, [url]);
  useEffect(() => {
    if (autoPlay && url) play();
  }, [autoPlay, url, play]);
  useEffect(
    () => () => {
      audio.current?.pause();
    },
    [],
  );
  if (!path) return null;
  return (
    <button type="button" className={className} onClick={play} disabled={!url}>
      {label}
    </button>
  );
}

export function MediaImage({ path, alt, className = "" }: { path: string | null | undefined; alt: string; className?: string }) {
  const url = useMediaUrl(path);
  if (!path) return null;
  if (!url) return <div className={`animate-pulse rounded-lg bg-foreground/5 ${className}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={`rounded-lg object-cover ${className}`} />;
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
      setError(e instanceof Error ? e.message : "Microphone unavailable");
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
          title={t.status === "missing" ? "missing" : t.status === "extra" ? "not in the text" : undefined}
        >
          {t.word}{" "}
        </span>
      ))}
    </p>
  );
}

export function DiffLegend() {
  return (
    <p className="text-xs text-muted">
      <span className="text-danger underline decoration-dotted">red</span> = missing or wrong ·{" "}
      <span className="text-warn line-through">amber</span> = not in the text
    </p>
  );
}

/** "Why?" — on-demand explanation of a chunk's structure. */
export function WhyButton({ chunk, context }: { chunk: string; context?: string | null }) {
  const { settings, langs } = useApp();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (text)
    return <div className="whitespace-pre-wrap rounded-lg bg-accent-soft/60 p-3 text-sm">{text}</div>;
  return (
    <div>
      <button
        type="button"
        className="btn btn-ghost text-muted"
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
        {busy ? "Thinking…" : "Why?"}
      </button>
      {err && <ErrorNote message={err} />}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
      <p>{message}</p>
      {onRetry && <button type="button" className="btn" onClick={onRetry}>Reintentar</button>}
    </div>
  );
}

/** What went wrong, in words anyone can act on. */
export function errText(e: unknown) {
  const text = e instanceof Error ? e.message : String((e as { message?: string } | null)?.message ?? e);
  // Each browser has its own words for "no connection".
  if (/load failed|failed to fetch|networkerror|network request failed|connection was lost|timed out|timeout|aborted/i.test(text))
    return "No hay conexión. No se ha perdido nada: inténtalo otra vez en un momento.";
  return text;
}
