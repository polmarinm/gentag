"use client";

import { ArrowRight, BookOpen, Check, Feather, Layers, Shuffle, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, NATIVE, TopBar, WhyButton } from "@/components/ui";
import { correctWriting, type WritingFeedback } from "@/lib/ai";
import { useDraft } from "@/lib/drafts";
import { useT, type Key } from "@/lib/i18n";
import { createItems, linkToSentences } from "@/lib/items";
import { textDir } from "@/lib/languages";
import { getApiKey } from "@/lib/openrouter";
import { usePractice } from "@/lib/practice";
import { supabase, must } from "@/lib/supabase";
import { createText, voiceSentences } from "@/lib/texts";
import type { Reason } from "@/lib/types";

const ANYONE = ["writing.p1", "writing.p2", "writing.p3", "writing.p4", "writing.p5", "writing.p6"] as const satisfies Key[];
/** Closer to what each one is learning for. */
const FOR_REASON: Record<Reason, Key[]> = {
  live: ["writing.live1", "writing.live2"], people: ["writing.people1", "writing.people2"], travel: ["writing.travel1", "writing.travel2"],
  work: ["writing.work1", "writing.work2"], culture: ["writing.culture1", "writing.culture2"], fun: ["writing.fun1", "writing.fun2"],
};

type Past = {
  id: string;
  prompt: string | null;
  original: string;
  feedback: WritingFeedback | null;
  created_at: string;
  text_id: string | null;
};
type Kept = { id: string; keep: boolean };

export default function WritingPage() {
  const t = useT();
  const { userId, settings, langs, profile } = useApp();
  const [prompts] = useState<Key[]>(() => [...(profile.reason ? FOR_REASON[profile.reason] : []), ...ANYONE]);
  const { note } = usePractice("writing");
  // Everything you type stays on this device until it is safely saved.
  const [draft, setDraft, clearDraft] = useDraft("writing");
  const [prompt, setPrompt, clearPrompt] = useDraft("writing-prompt", prompts[0]);
  const question = (prompts as string[]).includes(prompt) ? t(prompt as Key) : prompt;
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
    setBusy(t("busy.saving"));
    try {
      // Your words first: if the correction fails, they are already safe.
      const id = draftId || crypto.randomUUID();
      setDraftId(id);
      must(await supabase.from("writings").upsert({ id, prompt: question, original: draft }));
      setBusy(t("busy.correcting"));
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
    if (draft.trim() && draft !== p.original && !confirm(t("writing.replaceAsk"))) return;
    setDraft(p.original);
    setPrompt(p.prompt ?? prompts[0]);
    setDraftId(p.id);
  }

  /** Saves the corrected text among yours (already studied) and turns what is ticked into cards. */
  async function saveAsText() {
    if (!feedback || !writingId) return;
    setErr(null);
    try {
      setBusy(t("busy.saving"));
      const text = await createText(
        {
          id: newTextId,
          title: `${question} · ${new Date().toLocaleDateString()}`,
          content: feedback.corrected,
          source: "writing",
          studied: true,
        },
        langs.targetCode,
      );
      must(await supabase.from("writings").update({ text_id: text.id }).eq("id", writingId));
      const chunks = feedback.chunks.flatMap((c, i) =>
        kept[i]?.keep ? [{ id: kept[i].id, target: c.target, meaning: c.meaning, context: null, kind: "phrase" }] : [],
      );
      const cards = await createItems(userId, text.id, linkToSentences(chunks, text.sentences), settings, langs.targetCode, (d, of) => setBusy(`${t("busy.voice")} ${d}/${of}`));
      const voice = !getApiKey() ? { failed: 0 } : await voiceSentences(userId, text.sentences, settings, langs.targetCode, (_, d, of) => setBusy(`${t("busy.voice")} ${d}/${of}`));
      if (cards.failed || voice.failed) setErr(t("err.noVoice", { n: cards.failed + voice.failed }));
      setSavedTextId(text.id);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    clearPrompt(prompts[Math.floor(Math.random() * prompts.length)]);
    setFeedback(null);
    setWritingId(null);
    setSavedTextId(null);
    setErr(null);
  }

  return (
    <div className="space-y-5">
      <TopBar title={t("practice.write")} back="/practice" />

      {!feedback ? (
        <>
          <button className="btn w-full justify-between py-3 text-start text-base" disabled={!!busy}
            onClick={() => setPrompt(prompts[(prompts.indexOf(prompt as Key) + 1) % prompts.length])} aria-label={`${question}. ${t("writing.another")}`}>
            <span>{question}</span> <Shuffle className="size-5 shrink-0 text-accent" />
          </button>
          <textarea {...NATIVE} autoCapitalize="sentences" className="input min-h-48 text-lg leading-8" lang={langs.targetCode} dir={textDir(langs.targetCode)} placeholder={t("writing.in", { language: langs.targetNative })} aria-label={t("writing.in", { language: langs.targetNative })}
            disabled={!!busy} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button className="btn btn-primary btn-big" disabled={!draft.trim() || !!busy} onClick={correct}>
            <Sparkles className="size-6" /> {busy ?? t("writing.correct")}
          </button>
        </>
      ) : (
        <div className="space-y-5">
          <div className="space-y-2 rounded-2xl bg-accent-soft p-4">
            <p className="flex items-center gap-2 font-black text-accent"><Check className="size-6" strokeWidth={4} /> {t("writing.corrected")}</p>
            <p lang={langs.targetCode} dir={textDir(langs.targetCode)} className="whitespace-pre-wrap text-lg font-bold leading-8">{feedback.corrected}</p>
            <p className="text-sm">{feedback.comment}</p>
          </div>

          {feedback.mistakes.map((m, i) => (
            <div key={i} className="panel space-y-1 py-3">
              <p className="flex flex-wrap items-center gap-2 font-extrabold">
                <span className="text-danger line-through">{m.original}</span>
                <ArrowRight className="size-4 text-muted" />
                <span className="text-accent">{m.correction}</span>
              </p>
              <p className="text-sm text-muted">{m.explanation}</p>
              <WhyButton chunk={m.correction} context={feedback.corrected} />
            </div>
          ))}

          {!savedTextId ? (
            <div className="panel space-y-3">
              <p className="flex items-center gap-2 font-extrabold"><Layers className="size-5 text-accent" /> {t("writing.keep")}</p>
              {feedback.chunks.map((c, i) => (
                <label key={i} className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-6 shrink-0 accent-[var(--accent)]" checked={kept[i]?.keep ?? false} onChange={(e) => setKept((k) => k.map((v, j) => (j === i ? { ...v, keep: e.target.checked } : v)))} />
                  <span className="leading-tight"><span lang={langs.targetCode} className="block font-extrabold">{c.target}</span><span className="text-sm text-muted">{c.meaning}</span></span>
                </label>
              ))}
              <button className="btn btn-primary btn-big" disabled={!!busy} onClick={saveAsText}>{busy ?? t("save")}</button>
              <button className="btn btn-ghost w-full" onClick={reset} disabled={!!busy}>{t("skip")}</button>
            </div>
          ) : (
            <div className="grid gap-3">
              <Link className="btn btn-primary btn-big" href={`/texts/${savedTextId}`}><BookOpen className="size-6" /> {t("writing.open")}</Link>
              <button className="btn btn-big" onClick={reset}><Feather className="size-6" /> {t("writing.again")}</button>
            </div>
          )}
        </div>
      )}
      <ErrorNote message={err} />

      {past.length > 0 && !feedback && (
        <ul className="grid gap-2" aria-label={t("writing.past")}>
          {past.map((p) => (
            <li key={p.id}>
              <button className="panel flex w-full items-center gap-3 p-3 text-start" onClick={() => reopen(p)}>
                {p.feedback ? <Check className="size-5 shrink-0 text-accent" strokeWidth={4} /> : <Feather className="size-5 shrink-0 text-warn" />}
                <span className="min-w-0 flex-1 truncate">{p.original}</span>
                <span className="shrink-0 text-xs text-muted">{new Date(p.created_at).toLocaleDateString()}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
