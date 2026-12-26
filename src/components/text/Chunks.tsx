"use client";

import { AudioLines, Lightbulb, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, errText } from "@/components/ui";
import { suggestChunks, type ChunkSuggestion } from "@/lib/ai";
import { useDraft } from "@/lib/drafts";
import { createItems, linkToSentences, voiceItems, type NewChunk } from "@/lib/items";
import { useT } from "@/lib/i18n";
import { usePractice } from "@/lib/practice";
import { LEECH_LAPSES } from "@/lib/srs";
import { supabase, must } from "@/lib/supabase";
import type { Item } from "@/lib/types";
import type { TextProps } from "./props";

/** Chunks you already have, from any text, that appear in this one: they are skipped. */
async function knownIn(content: string): Promise<string[]> {
  const page = 1000; // the API never returns more at once
  const haystack = content.toLocaleLowerCase();
  const known: string[] = [];
  for (let from = 0; ; from += page) {
    const rows = must(await supabase.from("items").select("target").order("id").range(from, from + page - 1)) as { target: string }[];
    known.push(...rows.map((r) => r.target).filter((t) => haystack.includes(t.toLocaleLowerCase())));
    if (rows.length < page) return [...new Set(known)];
  }
}

type ItemWithCards = Item & { cards: { direction: string; state: number; lapses: number }[] };
type Draft = ChunkSuggestion & { id: string; keep: boolean };
const emptyManual = () => ({ id: crypto.randomUUID(), target: "", meaning: "" });

export default function Chunks({ text }: Pick<TextProps, "text">) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  usePractice("text", text.id);
  const [items, setItems] = useState<ItemWithCards[]>([]);
  // Suggestions cost money and time: they are kept until you create or discard them.
  const [saved, setSaved, discard] = useDraft(`chunks.${text.id}`);
  const drafts = useMemo(() => (saved ? (JSON.parse(saved) as Draft[]) : null), [saved]);
  const setDrafts = (d: Draft[]) => setSaved(JSON.stringify(d));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [manual, setManual] = useState(emptyManual);

  const load = useCallback(async () => {
    try {
      setItems(
        must(
          await supabase.from("items").select("*, cards(direction, state, lapses)").eq("text_id", text.id).order("position").order("created_at"),
        ) as ItemWithCards[],
      );
    } catch (e) {
      setErr(errText(e));
    }
  }, [text.id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function suggest() {
    setBusy(t("busy.thinking"));
    setErr(null);
    try {
      const known = await knownIn(text.content);
      const out = await suggestChunks(settings.models.chat, text.content, known, langs);
      setDrafts(out.map((c) => ({ ...c, id: crypto.randomUUID(), keep: true })));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  /** Returns whether they were saved. A chunk without its audio is still saved. */
  async function save(list: NewChunk[]): Promise<boolean> {
    setErr(null);
    try {
      const chunks = linkToSentences(list, text.sentences);
      setBusy(t("busy.saving"));
      const { failed } = await createItems(userId, text.id, chunks, settings, (d, of) => setBusy(`${t("busy.voice")} ${d}/${of}`));
      if (failed) setErr(t("err.noVoice", { n: failed }));
      await load();
      return true;
    } catch (e) {
      setErr(errText(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  const silent = items.filter((i) => !i.audio_path);
  async function addVoice() {
    setErr(null);
    setBusy(t("busy.voice"));
    const failed = await voiceItems(userId, silent, settings, (d, of) => setBusy(`${t("busy.voice")} ${d}/${of}`));
    if (failed) setErr(t("err.noVoice", { n: failed }));
    await load();
    setBusy(null);
  }

  const updateDraft = (i: number, patch: Partial<Draft>) =>
    drafts && setDrafts(drafts.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        {items.map((it) => {
          const rec = it.cards.find((c) => c.direction === "recognition");
          const lapses = Math.max(0, ...it.cards.map((c) => c.lapses));
          return (
            <div key={it.id} className="panel flex items-center gap-3 p-2.5">
              <AudioButton path={it.audio_path} />
              <Link href={`/items/${it.id}`} className="min-w-0 flex-1 leading-tight">
                <span lang={langs.targetCode} className="block font-extrabold">{it.target}</span>
                <span className="block text-sm text-muted">{it.meaning}</span>
              </Link>
              {it.mnemonic && <Lightbulb className="size-5 text-recite" />}
              <Strength state={rec?.state ?? 0} hard={lapses >= LEECH_LAPSES} both={it.cards.some((c) => c.direction === "production")} />
            </div>
          );
        })}
        {items.length === 0 && !drafts && <p className="py-4 text-center font-bold text-muted">{t("cards.none")}</p>}
      </div>

      {silent.length > 0 && <button className="btn w-full" onClick={addVoice} disabled={!!busy}><AudioLines className="size-5" /> {t("text.addVoice", { n: silent.length })}</button>}
      {!drafts && <button className="btn w-full" onClick={suggest} disabled={!!busy}><Sparkles className="size-5 text-recite" /> {t("cards.suggest")}</button>}
      {busy && <p role="status" className="text-center text-sm font-bold text-muted">{busy}</p>}
      <ErrorNote message={err} />

      {drafts && (
        <div className="panel space-y-3">
          {drafts.map((d, i) => (
            <div key={d.id} className={`flex items-center gap-2 ${d.keep ? "" : "opacity-40"}`}>
              <input type="checkbox" aria-label={d.target} checked={d.keep} onChange={(e) => updateDraft(i, { keep: e.target.checked })} className="size-6 shrink-0 accent-[var(--accent)]" />
              <div className="grid flex-1 gap-1">
                <input className="input font-extrabold" lang={langs.targetCode} value={d.target} onChange={(e) => updateDraft(i, { target: e.target.value })} />
                <input className="input" value={d.meaning} onChange={(e) => updateDraft(i, { meaning: e.target.value })} />
              </div>
            </div>
          ))}
          <button className="btn btn-primary btn-big" disabled={!!busy} onClick={async () => { if (await save(drafts.filter((d) => d.keep))) discard(); }}>
            {t("cards.create", { n: drafts.filter((d) => d.keep).length })}
          </button>
          <button className="btn btn-ghost w-full" onClick={() => discard()}>{t("cancel")}</button>
        </div>
      )}

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!manual.target.trim() || !manual.meaning.trim()) return;
          void save([manual]).then((ok) => ok && setManual(emptyManual()));
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <input className="input" lang={langs.targetCode} placeholder={langs.targetNative} aria-label={langs.targetNative} value={manual.target} onChange={(e) => setManual({ ...manual, target: e.target.value })} />
          <input className="input" placeholder={langs.baseNative} aria-label={langs.baseNative} value={manual.meaning} onChange={(e) => setManual({ ...manual, meaning: e.target.value })} />
        </div>
        <button className="btn" disabled={!!busy || !manual.target.trim() || !manual.meaning.trim()}><Plus className="size-5" /> {t("cards.add")}</button>
      </form>
    </div>
  );
}

/** Three bars: new, learning, known. Red when it keeps slipping. */
function Strength({ state, hard, both }: { state: number; hard: boolean; both: boolean }) {
  const t = useT();
  const lit = state === 0 ? 0 : state === 2 ? (both ? 3 : 2) : 1;
  return (
    <span className="flex items-end gap-0.5 pe-1" role="img" aria-label={hard ? t("cards.hard") : `${lit}/3`}>
      {[1, 2, 3].map((n) => <span key={n} className={`w-1.5 rounded-full ${["h-2", "h-3.5", "h-5"][n - 1]} ${n <= lit ? (hard ? "bg-danger" : "bg-accent") : "bg-border"}`} />)}
    </span>
  );
}
