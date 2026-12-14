"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorNote, errText } from "@/components/ui";
import { supabase, must } from "@/lib/supabase";
import type { Collection, TextRow } from "@/lib/types";

const STATUS_LABEL = { new: "new", studied: "studied", memorized: "memorized ★" } as const;

export default function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [col, setCol] = useState<Collection | null>(null);
  const [texts, setTexts] = useState<(Pick<TextRow, "id" | "title" | "status" | "source_type" | "position"> & { items: { count: number }[] })[]>([]);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    try {
      setCol(must(await supabase.from("collections").select("*").eq("id", id).single()) as Collection);
      setTexts(
        must(
          await supabase
            .from("texts")
            .select("id, title, status, source_type, position, items(count)")
            .eq("collection_id", id)
            .order("position")
            .order("created_at"),
        ) as typeof texts,
      );
    } catch (e) {
      setErr(errText(e));
    }
  }
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function rename() {
    const title = prompt("Collection name", col?.title);
    if (!title) return;
    await supabase.from("collections").update({ title }).eq("id", id);
    await load();
  }

  async function remove() {
    if (!confirm(`Delete “${col?.title}” with all its texts, cards and review history? This can't be undone.`)) return;
    const { error } = await supabase.from("collections").delete().eq("id", id);
    if (error) return setErr(error.message);
    router.replace("/library");
  }

  async function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= texts.length) return;
    const order = [...texts];
    [order[i], order[j]] = [order[j], order[i]];
    await Promise.all(order.map((t, idx) => supabase.from("texts").update({ position: idx }).eq("id", t.id)));
    await load();
  }

  if (!col) return <ErrorNote message={err} />;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/library" className="text-sm text-muted hover:text-foreground">← Library</Link>
          <h1 className="h1">{col.title}</h1>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={rename}>Rename</button>
          <button className="btn btn-danger" onClick={remove}>Delete</button>
          <Link className="btn btn-primary" href={`/library/${id}/new`}>+ Add text</Link>
        </div>
      </div>
      <ErrorNote message={err} />
      <ol className="grid gap-2">
        {texts.map((t, i) => (
          <li key={t.id} className="panel flex items-center gap-3 py-3">
            <div className="flex flex-col">
              <button className="text-xs text-muted hover:text-foreground" onClick={() => move(i, -1)} aria-label="Move up">▲</button>
              <button className="text-xs text-muted hover:text-foreground" onClick={() => move(i, 1)} aria-label="Move down">▼</button>
            </div>
            <Link href={`/texts/${t.id}`} className="flex flex-1 items-center justify-between gap-3">
              <span className="font-medium">{t.title}</span>
              <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                {t.source_type !== "paste" && <span>{t.source_type}</span>}
                <span>{t.items[0]?.count ?? 0} chunks</span>
                <span className={t.status === "new" ? "" : "chip"}>{STATUS_LABEL[t.status]}</span>
              </span>
            </Link>
          </li>
        ))}
        {texts.length === 0 && <p className="text-sm text-muted">No texts yet. Add the first one.</p>}
      </ol>
    </div>
  );
}
