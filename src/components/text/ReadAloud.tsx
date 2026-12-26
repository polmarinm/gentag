"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { BlobAudio, ErrorNote, errText, useRecorder } from "@/components/ui";
import { usePractice } from "@/lib/practice";
import type { TextProps } from "./props";
import TextBody from "./TextBody";
import { useSentencePlayer } from "./useSentencePlayer";

/** Read the text aloud, record yourself, compare with the reference audio. */
export default function ReadAloud({ text }: Pick<TextProps, "text">) {
  const { langs } = useApp();
  const rec = useRecorder();
  const { handsFree } = usePractice("speak", text.id);
  const player = useSentencePlayer(text.sentences, text.media_path);
  const [err, setErr] = useState<string | null>(null);
  const play = (from: number, to?: number) => player.play(from, to).catch((e) => setErr(errText(e)));
  const sounding = rec.recording || player.playing !== null;
  useEffect(() => handsFree(sounding), [sounding, handsFree]);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Listen, then read it aloud imitating the melody. Tap a sentence to hear only that one.
      </p>
      <div className="panel flex flex-wrap items-center gap-3">
        {player.playing === null ? (
          <button className="btn" onClick={() => play(0, text.sentences.length - 1)} disabled={rec.recording}>▶ Reference</button>
        ) : (
          <button className="btn" onClick={player.stop}>■ Stop</button>
        )}
        {!rec.recording ? (
          <button className="btn btn-primary" onClick={() => { player.stop(); void rec.start(); }}>● Record</button>
        ) : (
          <button className="btn btn-danger" onClick={rec.stop}>■ Stop</button>
        )}
        <BlobAudio blob={rec.blob} />
      </div>
      <ErrorNote message={rec.error ?? err} />
      <TextBody sentences={text.sentences} lang={langs.targetCode} playing={player.playing} word={player.word} onPick={rec.recording ? undefined : (i) => play(i)} />
    </div>
  );
}
