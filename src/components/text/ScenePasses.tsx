"use client";

import { useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, useMediaUrl } from "@/components/ui";
import { usePractice } from "@/lib/practice";
import { translateSentences } from "@/lib/texts";
import type { TextProps } from "./props";

const PASSES = [
  { n: 1, label: "1 · No subtitles", subs: "none" },
  { n: 2, label: "2 · Target subtitles", subs: "target" },
  { n: 3, label: "3 · Your-language subtitles", subs: "base" },
  { n: 4, label: "4 · Target subtitles again", subs: "target" },
] as const;

/** Ilis's 4-pass scene routine: none → target → base → target. */
export default function ScenePasses({ text, update }: TextProps) {
  const { settings, langs } = useApp();
  const { handsFree } = usePractice("listen", text.id);
  const url = useMediaUrl(text.media_path);
  const video = useRef<HTMLVideoElement>(null);
  const [pass, setPass] = useState<(typeof PASSES)[number]>(PASSES[0]);
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const current = text.sentences.find((x) => x.start_s !== null && time >= x.start_s && time <= (x.end_s ?? 0));

  async function choose(p: (typeof PASSES)[number]) {
    setPass(p);
    if (video.current) video.current.currentTime = 0;
    if (p.subs !== "base") return;
    setBusy(true);
    setErr(null);
    try {
      update({ sentences: await translateSentences(text.sentences, settings, langs) });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const subtitle = pass.subs === "target" ? current?.content : pass.subs === "base" ? current?.translation : null;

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
            playsInline
            className="max-h-[60vh] w-full"
            onPlay={() => handsFree(true)}
            onPause={() => handsFree(false)}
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
    </div>
  );
}
