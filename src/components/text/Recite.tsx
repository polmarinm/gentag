"use client";

import { Mic, Square, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { BlobAudio, DiffView, ErrorNote, errText, useRecorder } from "@/components/ui";
import { accuracyOf, closestDiff, type DiffToken } from "@/lib/diff";
import { asWritten } from "@/lib/heard";
import { useT } from "@/lib/i18n";
import { audioExt } from "@/lib/media";
import { whisperCode } from "@/lib/languages";
import { transcribe } from "@/lib/openrouter";
import { usePractice } from "@/lib/practice";
import { asItSounds } from "@/lib/reading";
import { supabase } from "@/lib/supabase";
import { completeStep } from "@/lib/texts";
import type { TextProps } from "./props";

const MEMORIZED_THRESHOLD = 0.95;

/** Recite from memory → Whisper transcribes → word diff against the text. */
export default function Recite({ text, update }: TextProps) {
  const t = useT();
  const { settings, langs } = useApp();
  const rec = useRecorder();
  const { handsFree } = usePractice("recite", text.id);
  useEffect(() => handsFree(rec.recording), [rec.recording, handsFree]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; tokens: DiffToken[]; accuracy: number } | null>(null);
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
      const said = await transcribe(settings.models.stt, rec.blob, `recital.${audioExt(rec.blob)}`, {
        language: whisperCode(langs.targetCode),
      });
      const heard = await asWritten(said.text, text.content, langs.targetCode);
      const d = closestDiff([text.content, text.sentences.map((s) => asItSounds(s.content, s.reading)).join(" ")], heard, langs.targetCode);
      const id = crypto.randomUUID();
      setResult({ id, ...d });
      await supabase.from("recitations").insert({
        id,
        text_id: text.id,
        transcript: said.text,
        accuracy: d.accuracy,
        diff: d.tokens,
      });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  function accepted(tokens: DiffToken[]) {
    if (!result) return;
    const accuracy = accuracyOf(tokens);
    setResult({ ...result, tokens, accuracy });
    void supabase.from("recitations").update({ accuracy, diff: tokens }).eq("id", result.id).then();
  }

  return (
    <div className="space-y-4 text-center">
      <p className="text-xl font-black">{t("recite.title")}</p>
      <p className="font-bold text-muted">{t("recite.how")}</p>
      <button
        onClick={() => {
          if (rec.recording) return rec.stop();
          setResult(null);
          void rec.start();
        }}
        disabled={busy} aria-label={t(rec.recording ? "stop" : "record")}
        className={`mx-auto flex size-24 items-center justify-center rounded-full border-b-8 text-white ${rec.recording ? "animate-pulse border-red-800 bg-danger" : "border-black/25 bg-recite"}`}
      >
        {rec.recording ? <Square className="size-10 fill-current" /> : <Mic className="size-12" />}
      </button>
      {rec.blob && !rec.recording && (
        <div className="space-y-3">
          <BlobAudio blob={rec.blob} />
          {!result && <button className="btn btn-primary btn-big" onClick={check} disabled={busy}>{busy ? t("busy.listening") : t("check")}</button>}
        </div>
      )}
      <ErrorNote message={rec.error ?? err} />

      {result && (
        <div className="panel animate-pop space-y-3">
          <p className="text-4xl font-black">{Math.round(result.accuracy * 100)} %</p>
          <DiffView tokens={result.tokens} onAccept={accepted} />
          {result.tokens.some((x) => x.status !== "ok") && <p className="text-sm font-bold text-muted">{t("recite.accept")}</p>}
          {result.accuracy >= MEMORIZED_THRESHOLD && text.status !== "memorized" && (
            <button
              className="btn btn-primary btn-big"
              onClick={() => {
                const now = new Date().toISOString();
                completeStep(text.id, "recite", result.accuracy);
                update({ status: "memorized", memorized_at: now, first_studied_at: text.first_studied_at ?? now });
              }}
            >
              <Star className="size-6 fill-current" /> {t("recite.star")}
            </button>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2" aria-label={t("recite.before")}>
          {history.map((h) => <span key={h.created_at} className="chip">{Math.round(h.accuracy * 100)} %</span>)}
        </div>
      )}
    </div>
  );
}
