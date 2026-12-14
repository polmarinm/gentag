"use client";

import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, useMediaUrl } from "@/components/ui";
import { translateText } from "@/lib/ai";
import { uploadMedia } from "@/lib/media";
import { textToSpeech } from "@/lib/openrouter";
import type { TextRow } from "@/lib/types";
import TextBody from "./TextBody";

export default function ReadListen({
  text,
  langs,
  patch,
  onStudied,
}: {
  text: TextRow;
  langs: { base: string; target: string };
  patch: (f: Partial<TextRow>) => Promise<void>;
  onStudied: () => void;
}) {
  const { settings, userId } = useApp();
  const audioUrl = useMediaUrl(text.audio_path ?? (text.source_type === "video" ? text.media_path : null));
  const [showTranslation, setShowTranslation] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState(text.notes ?? "");
  const [rate, setRate] = useState(1);
  const [err, setErr] = useState<string | null>(null);

  async function toggleTranslation() {
    if (showTranslation) return setShowTranslation(false);
    if (!text.translation) {
      setBusy("Translating…");
      try {
        await patch({ translation: await translateText(settings.models.chat, text.content, langs) });
      } catch (e) {
        setErr(errText(e));
        return setBusy(null);
      }
      setBusy(null);
    }
    setShowTranslation(true);
  }

  async function regenerateAudio() {
    setBusy("Generating audio…");
    setErr(null);
    try {
      const mp3 = await textToSpeech(settings.models.tts, settings.models.ttsVoice, text.content);
      await patch({ audio_path: await uploadMedia(userId, "audio", mp3, "mp3") });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function markStudied() {
    await patch({ status: "studied", first_studied_at: new Date().toISOString() });
    onStudied();
  }

  return (
    <div className="space-y-5">
      <div className="panel flex flex-wrap items-center gap-3">
        {audioUrl ? (
          text.source_type === "video" ? (
            <video src={audioUrl} controls className="max-h-64 w-full rounded-lg" ref={(v) => { if (v) v.playbackRate = rate; }} />
          ) : (
            <audio src={audioUrl} controls className="h-10 w-full max-w-md" ref={(a) => { if (a) a.playbackRate = rate; }} />
          )
        ) : (
          <span className="text-sm text-muted">No audio yet.</span>
        )}
        <select className="input w-auto" value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Speed">
          {[0.6, 0.75, 0.9, 1, 1.15].map((r) => <option key={r} value={r}>{r}×</option>)}
        </select>
        {text.source_type !== "video" && (
          <button className="btn btn-ghost text-muted" onClick={regenerateAudio} disabled={!!busy}>
            {text.audio_path ? "Regenerate audio" : "Generate audio"}
          </button>
        )}
        <button className="btn" onClick={toggleTranslation} disabled={!!busy}>
          {showTranslation ? "Hide translation" : "Show translation"}
        </button>
        {busy && <span className="text-sm text-muted">{busy}</span>}
      </div>
      <ErrorNote message={err} />

      <div className={`grid gap-6 ${showTranslation ? "md:grid-cols-2" : ""}`}>
        <TextBody content={text.content} language={langs.target} />
        {showTranslation && text.translation && (
          <div className="whitespace-pre-wrap text-lg leading-9 text-muted">{text.translation}</div>
        )}
      </div>

      <div>
        <label className="label">Pronunciation & study notes</label>
        <textarea
          className="input min-h-24"
          placeholder="Respell tricky words the way they sound, mark stress and melody (↗ ↘ ~), note anything you noticed."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== (text.notes ?? "") && patch({ notes })}
        />
      </div>

      {text.status === "new" && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 bg-accent-soft/40">
          <p className="text-sm">
            Listened and read along until you understand every word? Mark it studied to unlock its cards.
          </p>
          <button className="btn btn-primary" onClick={markStudied}>Mark as studied</button>
        </div>
      )}
    </div>
  );
}
