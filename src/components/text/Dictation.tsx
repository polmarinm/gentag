"use client";

import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { DiffLegend, DiffView, ErrorNote, errText } from "@/components/ui";
import { wordDiff } from "@/lib/diff";
import { usePractice } from "@/lib/practice";
import { hasSound, voiceSentences } from "@/lib/texts";
import type { TextProps } from "./props";
import { useSentencePlayer } from "./useSentencePlayer";

/** Hear a line, type it, see the differences. */
export default function Dictation({ text, update }: TextProps) {
  const { settings, userId, langs } = useApp();
  const practice = usePractice("dictation", text.id);
  const player = useSentencePlayer(text.sentences, text.media_path, { onPlaying: practice.handsFree });
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [scores, setScores] = useState<number[]>([]);
  const lines = text.sentences;
  const line = lines[i];

  async function play() {
    setErr(null);
    try {
      if (!hasSound(line)) {
        // Generated once and kept: next time it is already there.
        setBusy(true);
        const { failed, error } = await voiceSentences(userId, [line], settings, (voiced) =>
          update({ sentences: lines.map((s) => (s.id === voiced.id ? voiced : s)) }),
        );
        setBusy(false);
        if (failed) throw error;
        // Let the player see the new audio before asking for it.
        await new Promise((r) => setTimeout(r));
      }
      await player.play(i);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const result = checked ? wordDiff(line.content, answer) : null;

  function next() {
    player.stop();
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
      <p className="text-sm text-muted">Line {i + 1} of {lines.length}. Play it as many times as you need, then type what you hear.</p>
      <button className="btn btn-primary" onClick={play} disabled={busy}>{busy ? "…" : "▶ Play line"}</button>
      <textarea
        className="input min-h-20 text-lg"
        lang={langs.targetCode}
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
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
