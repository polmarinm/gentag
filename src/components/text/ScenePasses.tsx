"use client";

import { useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, useMediaUrl } from "@/components/ui";
import { translateSegments, translateText } from "@/lib/ai";
import type { TextRow } from "@/lib/types";

const PASSES = [
  { n: 1, label: "1 · No subtitles", subs: "none" },
  { n: 2, label: "2 · Target subtitles", subs: "target" },
  { n: 3, label: "3 · Your-language subtitles", subs: "base" },
  { n: 4, label: "4 · Target subtitles again", subs: "target" },
] as const;

/** Ilis's 4-pass scene routine: none → target → base → target. */
export default function ScenePasses({
  text,
  langs,
  patch,
}: {
  text: TextRow;
  langs: { base: string; target: string };
  patch: (f: Partial<TextRow>) => Promise<void>;
}) {
  const { settings } = useApp();
  const url = useMediaUrl(text.media_path);
  const video = useRef<HTMLVideoElement>(null);
  const [pass, setPass] = useState<(typeof PASSES)[number]>(PASSES[0]);
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const segments = text.segments ?? [];
  const idx = segments.findIndex((s) => time >= s.start && time <= s.end);

  async function choose(p: (typeof PASSES)[number]) {
    setPass(p);
    if (video.current) video.current.currentTime = 0;
    const missing = segments.length ? !text.segment_translations : !text.translation;
    if (p.subs !== "base" || !missing) return;
    setBusy(true);
    setErr(null);
    try {
      if (segments.length)
        await patch({ segment_translations: await translateSegments(settings.models.chat, segments.map((s) => s.text), langs) });
      else await patch({ translation: await translateText(settings.models.chat, text.content, langs) });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  let subtitle: string | null = null;
  if (pass.subs === "target" && idx >= 0) subtitle = segments[idx].text;
  if (pass.subs === "base" && idx >= 0) subtitle = text.segment_translations?.[idx] ?? null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Watch the whole scene once per pass. Copy useful lines into chunks as you go.
      </p>
      <div className="flex flex-wrap gap-2">
        {PASSES.map((p) => (
          <button
            key={p.n}
            className={`btn ${pass.n === p.n ? "btn-primary" : ""}`}
            onClick={() => void choose(p)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-xl bg-black">
        {url && (
          <video
            ref={video}
            src={url}
            controls
            className="max-h-[60vh] w-full"
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          />
        )}
        {subtitle && (
          <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-4">
            <span className="rounded bg-black/75 px-3 py-1 text-center text-lg text-white">{subtitle}</span>
          </div>
        )}
      </div>
      {busy && <p className="text-sm text-muted">Translating subtitles…</p>}
      <ErrorNote message={err} />
      {!segments.length && pass.subs !== "none" && (
        <div className="panel whitespace-pre-wrap leading-8">
          {pass.subs === "base" ? text.translation : text.content}
        </div>
      )}
    </div>
  );
}
