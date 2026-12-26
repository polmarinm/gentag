"use client";

import { AudioLines, Eye, EyeOff, NotebookPen, Play, Snail, Square } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, useMediaUrl } from "@/components/ui";
import { useDraft } from "@/lib/drafts";
import { useT } from "@/lib/i18n";
import { usePractice } from "@/lib/practice";
import { hasSound, translateSentences, voiceSentences } from "@/lib/texts";
import type { TextRow } from "@/lib/types";
import type { TextProps } from "./props";
import TextBody from "./TextBody";
import { useSentencePlayer } from "./useSentencePlayer";

export default function ReadListen({ text, update, patch }: TextProps & {
  patch: (f: Partial<TextRow>) => Promise<void>;
}) {
  const t = useT();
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
    setBusy(t("busy.translating"));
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
    setBusy(t("busy.voice"));
    const sentences = [...text.sentences];
    const { failed, error } = await voiceSentences(userId, sentences, settings, (s, done, total) => {
      sentences[sentences.findIndex((x) => x.id === s.id)] = s;
      update({ sentences: [...sentences] });
      setBusy(`${t("busy.voice")} ${done}/${total}`);
    });
    if (failed) setErr(`${t("err.noVoice", { n: failed })} ${errText(error)}`);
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
      {videoUrl && (
        <video src={videoUrl} controls playsInline className="max-h-64 w-full rounded-2xl" ref={(v) => { if (v) v.playbackRate = rate; }}
          onPlay={() => practice.handsFree(true)} onPause={() => practice.handsFree(false)} />
      )}
      <div className="flex items-center gap-2">
        {silent <= last && (
          <button className="btn btn-primary flex-1" onClick={player.playing === null ? () => play(0, last) : player.stop}>
            {player.playing === null ? <><Play className="size-5 fill-current" /> {t("playAll")}</> : <><Square className="size-5 fill-current" /> {t("stop")}</>}
          </button>
        )}
        <button className={`btn btn-icon ${rate < 1 ? "text-accent" : ""}`} onClick={() => setRate(rate < 1 ? 1 : 0.7)} aria-pressed={rate < 1} aria-label={t("listenSlowly")}><Snail className="size-6" /></button>
        <button className={`btn btn-icon ${showTranslation ? "text-accent" : ""}`} onClick={toggleTranslation} disabled={!!busy} aria-pressed={showTranslation} aria-label={t("translation")}>
          {showTranslation ? <Eye className="size-6" /> : <EyeOff className="size-6" />}
        </button>
      </div>
      {silent > 0 && <button className="btn w-full" onClick={addVoice} disabled={!!busy}><AudioLines className="size-5" /> {t("text.addVoice", { n: silent })}</button>}
      {busy && <p role="status" className="text-center text-sm font-bold text-muted">{busy}</p>}
      <ErrorNote message={err} />

      <TextBody sentences={text.sentences} lang={langs.targetCode} playing={player.playing} word={player.word} showTranslation={showTranslation} onPick={(i) => play(i)} />

      <details className="panel" open={!!notes || undefined}>
        <summary className="flex cursor-pointer items-center gap-2 font-extrabold text-muted"><NotebookPen className="size-5" /> {t("text.notes")}</summary>
        <textarea className="input mt-3 min-h-24" aria-label={t("text.notes")} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} />
      </details>
    </div>
  );
}
