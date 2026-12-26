"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { BlobAudio, DiffLegend, DiffView, ErrorNote, errText, useRecorder } from "@/components/ui";
import { wordDiff, type DiffToken } from "@/lib/diff";
import { audioExt } from "@/lib/media";
import { whisperCode } from "@/lib/languages";
import { transcribe } from "@/lib/openrouter";
import { usePractice } from "@/lib/practice";
import { supabase } from "@/lib/supabase";
import { completeStep } from "@/lib/texts";
import type { TextProps } from "./props";

const MEMORIZED_THRESHOLD = 0.95;

/** Recite from memory → Whisper transcribes → word diff against the text. */
export default function Recite({ text, update }: TextProps) {
  const { settings, langs } = useApp();
  const rec = useRecorder();
  const { handsFree } = usePractice("recite", text.id);
  useEffect(() => handsFree(rec.recording), [rec.recording, handsFree]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ tokens: DiffToken[]; accuracy: number; transcript: string } | null>(null);
  const [history, setHistory] = useState<{ accuracy: number; created_at: string }[]>([]);

  useEffect(() => {
    supabase
      .from("recitations")
      .select("accuracy, created_at")
      .eq("text_id", text.id)
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => setHistory(data ?? []));
  }, [text.id, result]);

  async function check() {
    if (!rec.blob) return;
    setBusy(true);
    setErr(null);
    try {
      const t = await transcribe(settings.models.stt, rec.blob, `recital.${audioExt(rec.blob)}`, {
        language: whisperCode(langs.targetCode),
      });
      const d = wordDiff(text.content, t.text);
      setResult({ ...d, transcript: t.text });
      await supabase.from("recitations").insert({
        text_id: text.id,
        transcript: t.text,
        accuracy: d.accuracy,
        diff: d.tokens,
      });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Recite the whole text from memory without looking. Whisper transcribes it and shows what you missed.
        At {Math.round(MEMORIZED_THRESHOLD * 100)}% or more you can mark it as known by heart.
      </p>
      <div className="panel flex flex-wrap items-center gap-3">
        {!rec.recording ? (
          <button className="btn btn-primary" onClick={() => { setResult(null); void rec.start(); }}>● Start reciting</button>
        ) : (
          <button className="btn btn-danger" onClick={rec.stop}>■ Done</button>
        )}
        <BlobAudio blob={rec.blob} />
        {rec.blob && !rec.recording && (
          <button className="btn" onClick={check} disabled={busy}>{busy ? "Transcribing…" : "Check it"}</button>
        )}
      </div>
      <ErrorNote message={rec.error ?? err} />

      {result && (
        <div className="panel space-y-3">
          <p className="text-lg font-semibold">{Math.round(result.accuracy * 100)}% accurate</p>
          <DiffView tokens={result.tokens} />
          <DiffLegend />
          <details className="text-sm text-muted">
            <summary>What Whisper heard</summary>
            <p className="mt-2 whitespace-pre-wrap">{result.transcript}</p>
          </details>
          {result.accuracy >= MEMORIZED_THRESHOLD && text.status !== "memorized" && (
            <button
              className="btn btn-primary"
              onClick={() => {
                const now = new Date().toISOString();
                completeStep(text.id, "recite", result.accuracy);
                update({ status: "memorized", memorized_at: now, first_studied_at: text.first_studied_at ?? now });
              }}
            >
              ★ Mark as known by heart
            </button>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div>
          <p className="label">Previous recitals</p>
          <div className="flex flex-wrap gap-2">
            {history.map((h) => (
              <span key={h.created_at} className="chip" title={new Date(h.created_at).toLocaleString()}>
                {Math.round(h.accuracy * 100)}%
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
