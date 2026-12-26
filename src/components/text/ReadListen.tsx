"use client";

import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, useMediaUrl } from "@/components/ui";
import { useDraft } from "@/lib/drafts";
import { usePractice } from "@/lib/practice";
import { completeStep, hasSound, translateSentences, voiceSentences } from "@/lib/texts";
import type { TextRow } from "@/lib/types";
import type { TextProps } from "./props";
import TextBody from "./TextBody";
import { useSentencePlayer } from "./useSentencePlayer";

export default function ReadListen({ text, update, patch, onStudied }: TextProps & {
  patch: (f: Partial<TextRow>) => Promise<void>;
  onStudied: () => void;
}) {
  const { settings, userId, langs } = useApp();
  const practice = usePractice("listen", text.id);
  const videoUrl = useMediaUrl(text.source_type === "video" ? text.media_path : null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes, notesSaved] = useDraft(`notes.${text.id}`, text.notes ?? "");
  const [rate, setRate] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  const player = useSentencePlayer(text.sentences, text.media_path, { rate, onPlaying: practice.handsFree });
  const last = text.sentences.length - 1;
  const silent = text.sentences.filter((s) => !hasSound(s)).length;

  const play = (from: number, to?: number) => {
    setErr(null);
    player.play(from, to).catch((e) => setErr(errText(e)));
  };

  async function toggleTranslation() {
    if (showTranslation) return setShowTranslation(false);
    setErr(null);
    setBusy("Translating…");
    try {
      update({ sentences: await translateSentences(text.sentences, settings, langs) });
      setShowTranslation(true);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function addVoice() {
    setErr(null);
    setBusy("Generating audio…");
    const sentences = [...text.sentences];
    const { failed, error } = await voiceSentences(userId, sentences, settings, (s, done, total) => {
      sentences[sentences.findIndex((x) => x.id === s.id)] = s;
      update({ sentences: [...sentences] });
      setBusy(`Generating audio… ${done}/${total}`);
    });
    if (failed) setErr(`${failed} sentences still have no audio. ${errText(error)}`);
    setBusy(null);
  }

  async function saveNotes() {
    if (notes === (text.notes ?? "")) return;
    try {
      await patch({ notes });
      notesSaved(notes);
    } catch {
      // Still in the draft; it is saved next time you leave the box.
    }
  }

  return (
    <div className="space-y-5">
      <div className="panel flex flex-wrap items-center gap-3">
        {videoUrl && (
          <video src={videoUrl} controls playsInline className="max-h-64 w-full rounded-lg" ref={(v) => { if (v) v.playbackRate = rate; }}
            onPlay={() => practice.handsFree(true)} onPause={() => practice.handsFree(false)} />
        )}
        {silent <= last &&
          (player.playing === null ? (
            <button className="btn btn-primary" onClick={() => play(0, last)}>▶ Play all</button>
          ) : (
            <button className="btn btn-primary" onClick={player.stop}>■ Stop</button>
          ))}
        <select className="input w-auto" value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Speed">
          {[0.6, 0.75, 0.9, 1, 1.15].map((r) => <option key={r} value={r}>{r}×</option>)}
        </select>
        {silent > 0 && (
          <button className="btn" onClick={addVoice} disabled={!!busy}>
            {silent > last ? "Generate audio" : `Generate the ${silent} missing`}
          </button>
        )}
        <button className="btn" onClick={toggleTranslation} disabled={!!busy}>
          {showTranslation ? "Hide translation" : "Show translation"}
        </button>
        {busy && <span className="text-sm text-muted">{busy}</span>}
      </div>
      <ErrorNote message={err} />

      <TextBody sentences={text.sentences} lang={langs.targetCode} playing={player.playing} word={player.word} showTranslation={showTranslation} onPick={(i) => play(i)} />

      <div>
        <label className="label">Pronunciation & study notes</label>
        <textarea
          className="input min-h-24"
          placeholder="Respell tricky words the way they sound, mark stress and melody (↗ ↘ ~), note anything you noticed."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
        />
      </div>

      {text.status === "new" && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 bg-accent-soft/40">
          <p className="text-sm">
            Listened and read along until you understand every word? Mark it studied to unlock its cards.
          </p>
          <button
            className="btn btn-primary"
            onClick={() => {
              completeStep(text.id, "listen");
              update({ status: "studied", first_studied_at: new Date().toISOString() });
              onStudied();
            }}
          >
            Mark as studied
          </button>
        </div>
      )}
    </div>
  );
}
