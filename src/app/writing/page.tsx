"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, WhyButton, errText } from "@/components/ui";
import { correctWriting, type WritingFeedback } from "@/lib/ai";
import { useDraft } from "@/lib/drafts";
import { createItems, linkToSentences } from "@/lib/items";
import { usePractice } from "@/lib/practice";
import { supabase, must } from "@/lib/supabase";
import { createText, voiceSentences } from "@/lib/texts";

const PROMPTS = [
  "What did you do today?",
  "What are you planning for tomorrow?",
  "Describe the room you're in.",
  "Tell a short story about someone you saw recently.",
  "What's something you changed your mind about?",
  "Describe a scene from a series or film you watched.",
];

type Past = {
  id: string;
  prompt: string | null;
  original: string;
  feedback: WritingFeedback | null;
  created_at: string;
  text_id: string | null;
};
type Kept = { id: string; keep: boolean };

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
  const { note } = usePractice("writing");
  // Everything you type stays on this device until it is safely saved.
  const [draft, setDraft, clearDraft] = useDraft("writing");
  const [prompt, setPrompt, clearPrompt] = useDraft("writing-prompt", PROMPTS[0]);
  /** Which row this draft is saved as: correcting it again updates the same one. */
  const [draftId, setDraftId, clearDraftId] = useDraft("writing-id");
  const [feedback, setFeedback] = useState<WritingFeedback | null>(null);
  const [writingId, setWritingId] = useState<string | null>(null);
  const [savedTextId, setSavedTextId] = useState<string | null>(null);
  const [newTextId, setNewTextId] = useState(() => crypto.randomUUID());
  const [kept, setKept] = useState<Kept[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [past, setPast] = useState<Past[]>([]);

  useEffect(() => {
    supabase
      .from("writings")
      .select("id, prompt, original, feedback, created_at, text_id")
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => setPast((data ?? []) as Past[]));
  }, [writingId, savedTextId]);

  function show(id: string, fb: WritingFeedback, textId: string | null) {
    setWritingId(id);
    setFeedback(fb);
    setKept(fb.chunks.map(() => ({ id: crypto.randomUUID(), keep: true })));
    setSavedTextId(textId);
    setNewTextId(crypto.randomUUID());
  }

  async function correct() {
    setErr(null);
    setBusy("Saving…");
    try {
      // Your words first: if the correction fails, they are already safe.
      const id = draftId || crypto.randomUUID();
      setDraftId(id);
      must(await supabase.from("writings").upsert({ id, prompt, original: draft }));
      setBusy("Correcting…");
      const fb = await correctWriting(settings.models.chat, draft, langs);
      must(await supabase.from("writings").update({ corrected: fb.corrected, feedback: fb }).eq("id", id));
      note({ mistakes: fb.mistakes.length, words: draft.trim().split(/\s+/).length });
      show(id, fb, null);
      clearDraft();
      clearDraftId();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  /** Reopens a correction, or puts an uncorrected writing back in the box. */
  function reopen(p: Past) {
    setErr(null);
    if (p.feedback) return show(p.id, p.feedback, p.text_id);
    if (draft.trim() && draft !== p.original && !confirm("Se cambiará lo que tienes escrito ahora. ¿Seguir?")) return;
    setDraft(p.original);
    setPrompt(p.prompt ?? PROMPTS[0]);
    setDraftId(p.id);
  }

  /** Saves the corrected text into "My writing" (already studied) and adds the ticked chunks as cards. */
  async function saveAsText() {
    if (!feedback || !writingId) return;
    setErr(null);
    try {
      setBusy("Saving text…");
      const text = await createText(
        {
          id: newTextId,
          title: `${new Date().toLocaleDateString()} — ${prompt}`,
          content: feedback.corrected,
          collectionId: await writingCollectionId(),
          source: "writing",
          studied: true,
        },
        langs.targetCode,
      );
      must(await supabase.from("writings").update({ text_id: text.id }).eq("id", writingId));
      const chunks = feedback.chunks.flatMap((c, i) =>
        kept[i]?.keep ? [{ id: kept[i].id, target: c.target, meaning: c.meaning, context: null, kind: "phrase" }] : [],
      );
      const cards = await createItems(userId, text.id, linkToSentences(chunks, text.sentences), settings, (d, t) => setBusy(`Creating cards… ${d}/${t}`));
      const voice = await voiceSentences(userId, text.sentences, settings, (_, d, t) => setBusy(`Creating audio… ${d}/${t}`));
      if (cards.failed || voice.failed) setErr("Guardado, pero falta parte del audio. Puedes generarlo desde el texto.");
      setSavedTextId(text.id);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    clearPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)]);
    setFeedback(null);
    setWritingId(null);
    setSavedTextId(null);
    setErr(null);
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
          <textarea className="input min-h-48 text-lg leading-8" lang={langs.targetCode} disabled={!!busy} value={draft} onChange={(e) => setDraft(e.target.value)} />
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
                  <input type="checkbox" checked={kept[i]?.keep ?? false} onChange={(e) => setKept((k) => k.map((v, j) => (j === i ? { ...v, keep: e.target.checked } : v)))} />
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
                <button className="truncate text-start hover:text-foreground" onClick={() => reopen(p)}>{p.original}</button>
                <span className="shrink-0">{p.feedback ? new Date(p.created_at).toLocaleDateString() : "sin corregir"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
