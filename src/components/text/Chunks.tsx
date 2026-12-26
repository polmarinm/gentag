"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, errText } from "@/components/ui";
import { suggestChunks, type ChunkSuggestion } from "@/lib/ai";
import { useDraft } from "@/lib/drafts";
import { createItems, linkToSentences, voiceItems, type NewChunk } from "@/lib/items";
import { usePractice } from "@/lib/practice";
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

const STATE = ["new", "learning", "review", "relearning"];

export default function Chunks({ text }: Pick<TextProps, "text">) {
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
    setBusy("Finding chunks…");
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
      setBusy("Creating cards…");
      const { failed } = await createItems(userId, text.id, chunks, settings, (d, t) => setBusy(`Creating audio… ${d}/${t}`));
      if (failed) setErr(`Tarjetas creadas, pero ${failed} se han quedado sin voz.`);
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
    setBusy("Creating audio…");
    const failed = await voiceItems(userId, silent, settings, (d, t) => setBusy(`Creating audio… ${d}/${t}`));
    if (failed) setErr(`${failed} tarjetas siguen sin voz. Revisa la conexión o la clave de OpenRouter.`);
    await load();
    setBusy(null);
  }

  const updateDraft = (i: number, patch: Partial<Draft>) =>
    drafts && setDrafts(drafts.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div className="space-y-5">
      {text.status === "new" && (
        <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">
          You can create chunks now, but their cards only start appearing in Review after you mark the text studied.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={suggest} disabled={!!busy}>Suggest chunks</button>
        {silent.length > 0 && <button className="btn" onClick={addVoice} disabled={!!busy}>Generate {silent.length} missing audios</button>}
        {busy && <span className="self-center text-sm text-muted">{busy}</span>}
      </div>
      <ErrorNote message={err} />

      {drafts && (
        <div className="panel space-y-3">
          <p className="text-sm text-muted">Untick what you don&apos;t want, fix anything, then create the cards.</p>
          {drafts.map((d, i) => (
            <div key={d.id} className={`grid gap-2 md:grid-cols-[auto_1fr_1fr] ${d.keep ? "" : "opacity-40"}`}>
              <input type="checkbox" checked={d.keep} onChange={(e) => updateDraft(i, { keep: e.target.checked })} className="mt-3" />
              <input className="input" value={d.target} onChange={(e) => updateDraft(i, { target: e.target.value })} />
              <input className="input" value={d.meaning} onChange={(e) => updateDraft(i, { meaning: e.target.value })} />
            </div>
          ))}
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={!!busy} onClick={async () => { if (await save(drafts.filter((d) => d.keep))) discard(); }}>
              Create {drafts.filter((d) => d.keep).length} cards
            </button>
            <button className="btn btn-ghost" onClick={() => discard()}>Discard</button>
          </div>
        </div>
      )}

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!manual.target.trim() || !manual.meaning.trim()) return;
          void save([manual]).then((ok) => ok && setManual(emptyManual()));
        }}
      >
        <input className="input flex-1" placeholder={`Chunk in ${langs.target}`} value={manual.target} onChange={(e) => setManual({ ...manual, target: e.target.value })} />
        <input className="input flex-1" placeholder={`Meaning in ${langs.base}`} value={manual.meaning} onChange={(e) => setManual({ ...manual, meaning: e.target.value })} />
        <button className="btn" disabled={!!busy}>Add</button>
      </form>

      <div className="grid gap-2">
        {items.map((it) => {
          const rec = it.cards.find((c) => c.direction === "recognition");
          const lapses = Math.max(0, ...it.cards.map((c) => c.lapses));
          return (
            <div key={it.id} className="panel flex flex-wrap items-center gap-3 py-2.5">
              <AudioButton path={it.audio_path} label="▶" className="btn btn-ghost px-2" />
              <Link href={`/items/${it.id}`} className="flex flex-1 flex-wrap items-baseline gap-x-3">
                <span className="font-medium">{it.target}</span>
                <span className="text-sm text-muted">{it.meaning}</span>
              </Link>
              <span className="flex gap-1.5 text-xs text-muted">
                {it.mnemonic && <span title="has mnemonic">💡</span>}
                {(it.image_path || it.mnemonic_image_path) && <span title="has image">🖼</span>}
                {lapses >= 4 && <span className="text-danger">leech</span>}
                <span>{rec ? STATE[rec.state] : ""}</span>
                {it.cards.some((c) => c.direction === "production") && <span className="chip">+production</span>}
              </span>
            </div>
          );
        })}
        {items.length === 0 && !drafts && <p className="text-sm text-muted">No chunks yet.</p>}
      </div>
    </div>
  );
}
