"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, WhyButton, errText } from "@/components/ui";
import { correctWriting, type WritingFeedback } from "@/lib/ai";
import { createItems } from "@/lib/items";
import { uploadMedia } from "@/lib/media";
import { startSession } from "@/lib/metrics";
import { textToSpeech } from "@/lib/openrouter";
import { supabase, must } from "@/lib/supabase";

const PROMPTS = [
  "What did you do today?",
  "What are you planning for tomorrow?",
  "Describe the room you're in.",
  "Tell a short story about someone you saw recently.",
  "What's something you changed your mind about?",
  "Describe a scene from a series or film you watched.",
];

type Past = { id: string; prompt: string | null; original: string; created_at: string; text_id: string | null };

async function writingCollectionId(): Promise<string> {
  const existing = await supabase.from("collections").select("id").eq("kind", "writing").maybeSingle();
  if (existing.data) return existing.data.id;
  const { count } = await supabase.from("collections").select("id", { count: "exact", head: true });
  const created = must(
    await supabase.from("collections").insert({ title: "My writing", kind: "writing", position: count ?? 0 }).select("id").single(),
  ) as { id: string };
  return created.id;
}

export default function WritingPage() {
  const { userId, settings, langs } = useApp();
  const [prompt, setPrompt] = useState(PROMPTS[0]);
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState<WritingFeedback | null>(null);
  const [writingId, setWritingId] = useState<string | null>(null);
  const [savedTextId, setSavedTextId] = useState<string | null>(null);
  const [keep, setKeep] = useState<boolean[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [past, setPast] = useState<Past[]>([]);

  useEffect(() => {
    supabase
      .from("writings")
      .select("id, prompt, original, created_at, text_id")
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => setPast(data ?? []));
  }, [writingId]);

  async function correct() {
    setBusy("Correcting…");
    setErr(null);
    const close = await startSession("writing");
    try {
      const fb = await correctWriting(settings.models.chat, draft, langs);
      setFeedback(fb);
      setKeep(fb.chunks.map(() => true));
      const row = must(
        await supabase.from("writings").insert({ prompt, original: draft, corrected: fb.corrected, feedback: fb }).select("id").single(),
      ) as { id: string };
      setWritingId(row.id);
      await close({ mistakes: fb.mistakes.length, words: draft.split(/\s+/).length });
    } catch (e) {
      setErr(errText(e));
      await close({ error: true });
    } finally {
      setBusy(null);
    }
  }

  /** Saves the corrected text into "My writing" (already studied) and adds the ticked chunks as cards. */
  async function saveAsText() {
    if (!feedback || !writingId) return;
    setErr(null);
    try {
      setBusy("Saving text…");
      const collection_id = await writingCollectionId();
      let audio_path: string | null = null;
      try {
        audio_path = await uploadMedia(userId, "audio", await textToSpeech(settings.models.tts, settings.models.ttsVoice, feedback.corrected), "mp3");
      } catch (e) {
        console.warn("TTS failed", e);
      }
      const { count } = await supabase.from("texts").select("id", { count: "exact", head: true }).eq("collection_id", collection_id);
      const text = must(
        await supabase
          .from("texts")
          .insert({
            collection_id,
            title: `${new Date().toLocaleDateString()} — ${prompt}`,
            content: feedback.corrected,
            source_type: "writing",
            audio_path,
            status: "studied",
            first_studied_at: new Date().toISOString(),
            position: count ?? 0,
          })
          .select("id")
          .single(),
      ) as { id: string };
      await supabase.from("writings").update({ text_id: text.id }).eq("id", writingId);
      const chunks = feedback.chunks.filter((_, i) => keep[i]).map((c) => ({ ...c, context: null, kind: "phrase" }));
      await createItems(userId, text.id, chunks, settings, (d, t) => setBusy(`Creating cards… ${d}/${t}`));
      setSavedTextId(text.id);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setDraft("");
    setFeedback(null);
    setWritingId(null);
    setSavedTextId(null);
    setPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)]);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="h1">Writing</h1>
        <p className="text-sm text-muted">
          Write a few sentences in {langs.target} — about your day, your plans, anything. Mistakes are the point.
        </p>
      </div>

      {!feedback ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip">{prompt}</span>
            <button className="text-xs text-muted hover:text-foreground" onClick={() => setPrompt(PROMPTS[(PROMPTS.indexOf(prompt) + 1) % PROMPTS.length])}>
              another prompt
            </button>
          </div>
          <textarea className="input min-h-48 text-lg leading-8" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button className="btn btn-primary" disabled={!draft.trim() || !!busy} onClick={correct}>
            {busy ?? "Correct it"}
          </button>
        </>
      ) : (
        <div className="space-y-5">
          <div className="panel space-y-2">
            <p className="label">Corrected</p>
            <p className="whitespace-pre-wrap text-lg leading-8">{feedback.corrected}</p>
            <p className="text-sm text-muted">{feedback.comment}</p>
          </div>

          {feedback.mistakes.length > 0 && (
            <div className="space-y-2">
              <p className="label">Mistakes</p>
              {feedback.mistakes.map((m, i) => (
                <div key={i} className="panel space-y-1 py-3">
                  <p>
                    <span className="text-danger line-through">{m.original}</span> → <span className="font-medium text-accent">{m.correction}</span>
                  </p>
                  <p className="text-sm text-muted">{m.explanation}</p>
                  <WhyButton chunk={m.correction} context={feedback.corrected} />
                </div>
              ))}
            </div>
          )}

          {!savedTextId ? (
            <div className="panel space-y-3">
              <p className="text-sm">
                Save the corrected version as a text (in “My writing”) to memorize it, and turn these chunks into cards:
              </p>
              {feedback.chunks.map((c, i) => (
                <label key={i} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={keep[i] ?? false} onChange={(e) => setKeep((k) => k.map((v, j) => (j === i ? e.target.checked : v)))} />
                  <span className="font-medium">{c.target}</span> <span className="text-muted">— {c.meaning}</span>
                </label>
              ))}
              <div className="flex gap-2">
                <button className="btn btn-primary" disabled={!!busy} onClick={saveAsText}>{busy ?? "Save text + cards"}</button>
                <button className="btn btn-ghost" onClick={reset}>Skip</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Link className="btn btn-primary" href={`/texts/${savedTextId}`}>Open the text</Link>
              <button className="btn" onClick={reset}>Write another</button>
            </div>
          )}
        </div>
      )}
      <ErrorNote message={err} />

      {past.length > 0 && !feedback && (
        <div>
          <p className="label">Recent</p>
          <ul className="space-y-1 text-sm">
            {past.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 text-muted">
                <span className="truncate">{p.original}</span>
                {p.text_id ? <Link href={`/texts/${p.text_id}`} className="shrink-0 hover:text-foreground">open</Link> : <span className="shrink-0">{new Date(p.created_at).toLocaleDateString()}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
