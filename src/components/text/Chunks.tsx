"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, errText } from "@/components/ui";
import { suggestChunks, type ChunkSuggestion } from "@/lib/ai";
import { createItems } from "@/lib/items";
import { supabase, must } from "@/lib/supabase";
import type { Item, TextRow } from "@/lib/types";

type ItemWithCards = Item & { cards: { direction: string; state: number; lapses: number }[] };
type Draft = ChunkSuggestion & { keep: boolean };

const STATE = ["new", "learning", "review", "relearning"];

export default function Chunks({ text }: { text: TextRow }) {
  const { userId, settings, langs } = useApp();
  const [items, setItems] = useState<ItemWithCards[]>([]);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [manual, setManual] = useState({ target: "", meaning: "" });

  const load = useCallback(async () => {
    setItems(
      must(
        await supabase.from("items").select("*, cards(direction, state, lapses)").eq("text_id", text.id).order("created_at"),
      ) as ItemWithCards[],
    );
  }, [text.id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function suggest() {
    setBusy("Finding chunks…");
    setErr(null);
    try {
      // Everything you already have (across all texts) is skipped.
      const known = (must(await supabase.from("items").select("target").limit(3000)) as { target: string }[]).map((r) => r.target);
      const out = await suggestChunks(settings.models.chat, text.content, known, langs);
      setDrafts(out.map((c) => ({ ...c, keep: true })));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function save(list: { target: string; meaning: string; context?: string | null; kind?: string | null }[]) {
    setErr(null);
    try {
      await createItems(userId, text.id, list, settings, (d, t) => setBusy(`Creating cards and audio… ${d}/${t}`));
      setDrafts(null);
      await load();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  const updateDraft = (i: number, patch: Partial<Draft>) =>
    setDrafts((d) => d && d.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div className="space-y-5">
      {text.status === "new" && (
        <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">
          You can create chunks now, but their cards only start appearing in Review after you mark the text studied.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={suggest} disabled={!!busy}>Suggest chunks</button>
        {busy && <span className="self-center text-sm text-muted">{busy}</span>}
      </div>
      <ErrorNote message={err} />

      {drafts && (
        <div className="panel space-y-3">
          <p className="text-sm text-muted">Untick what you don&apos;t want, fix anything, then create the cards.</p>
          {drafts.map((d, i) => (
            <div key={i} className={`grid gap-2 md:grid-cols-[auto_1fr_1fr] ${d.keep ? "" : "opacity-40"}`}>
              <input type="checkbox" checked={d.keep} onChange={(e) => updateDraft(i, { keep: e.target.checked })} className="mt-3" />
              <input className="input" value={d.target} onChange={(e) => updateDraft(i, { target: e.target.value })} />
              <input className="input" value={d.meaning} onChange={(e) => updateDraft(i, { meaning: e.target.value })} />
            </div>
          ))}
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={!!busy} onClick={() => save(drafts.filter((d) => d.keep))}>
              Create {drafts.filter((d) => d.keep).length} cards
            </button>
            <button className="btn btn-ghost" onClick={() => setDrafts(null)}>Discard</button>
          </div>
        </div>
      )}

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!manual.target.trim() || !manual.meaning.trim()) return;
          void save([{ ...manual, context: null }]).then(() => setManual({ target: "", meaning: "" }));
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
