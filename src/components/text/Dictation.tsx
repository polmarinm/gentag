"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { DiffLegend, DiffView, ErrorNote, errText, useMediaUrl } from "@/components/ui";
import { splitSentences, wordDiff } from "@/lib/diff";
import { textToSpeech } from "@/lib/openrouter";
import type { TextRow } from "@/lib/types";

/** Hear a line, type it, see the differences. */
export default function Dictation({ text }: { text: TextRow }) {
  const { settings } = useApp();
  const isVideo = text.source_type === "video" && !!text.segments?.length;
  const lines = useMemo(
    () => (isVideo ? text.segments!.map((s) => s.text) : splitSentences(text.content)),
    [isVideo, text],
  );
  const videoUrl = useMediaUrl(isVideo ? text.media_path : null);
  const media = useRef<HTMLVideoElement>(null);
  const cache = useRef(new Map<number, string>());
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [scores, setScores] = useState<number[]>([]);

  useEffect(
    () => () => {
      cache.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [],
  );

  async function play() {
    setErr(null);
    if (isVideo && media.current) {
      const seg = text.segments![i];
      const v = media.current;
      v.currentTime = seg.start;
      void v.play();
      const stopAt = () => {
        if (v.currentTime >= seg.end) {
          v.pause();
          v.removeEventListener("timeupdate", stopAt);
        }
      };
      v.addEventListener("timeupdate", stopAt);
      return;
    }
    try {
      let url = cache.current.get(i);
      if (!url) {
        setBusy(true);
        url = URL.createObjectURL(await textToSpeech(settings.models.tts, settings.models.ttsVoice, lines[i]));
        cache.current.set(i, url);
      }
      void new Audio(url).play();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const result = checked ? wordDiff(lines[i], answer) : null;

  function next() {
    if (result) setScores((s) => [...s, result.accuracy]);
    setI((x) => x + 1);
    setAnswer("");
    setChecked(false);
  }

  if (i >= lines.length) {
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    return (
      <div className="panel space-y-3">
        <p className="font-medium">Done — average accuracy {Math.round(avg * 100)}%.</p>
        <button className="btn" onClick={() => { setI(0); setScores([]); }}>Again</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isVideo && videoUrl && <video ref={media} src={videoUrl} className="hidden" />}
      <p className="text-sm text-muted">Line {i + 1} of {lines.length}. Play it as many times as you need, then type what you hear.</p>
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={play} disabled={busy}>{busy ? "…" : "▶ Play line"}</button>
      </div>
      <textarea
        className="input min-h-20 text-lg"
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        disabled={checked}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (checked) next();
            else setChecked(true);
          }
        }}
      />
      <ErrorNote message={err} />
      {result ? (
        <div className="panel space-y-2">
          <DiffView tokens={result.tokens} />
          <DiffLegend />
          <button className="btn btn-primary" onClick={next}>Next (Enter)</button>
        </div>
      ) : (
        <button className="btn" onClick={() => setChecked(true)} disabled={!answer.trim()}>Check (Enter)</button>
      )}
    </div>
  );
}
