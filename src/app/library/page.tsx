"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PathGrid from "@/components/PathGrid";
import { ErrorNote, errText } from "@/components/ui";
import { supabase, must } from "@/lib/supabase";
import type { Collection } from "@/lib/types";

type Row = Collection & { texts: { status: string }[] };

export default function LibraryPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    try {
      setRows(must(await supabase.from("collections").select("*, texts(status)").order("position").order("created_at")) as Row[]);
    } catch (e) {
      setErr(errText(e));
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      must(await supabase.from("collections").insert({ title: title.trim(), position: rows?.length ?? 0 }));
      setTitle("");
      await load();
    } catch (e) {
      setErr(errText(e));
    }
  }

  async function move(i: number, dir: -1 | 1) {
    if (!rows) return;
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const order = [...rows];
    [order[i], order[j]] = [order[j], order[i]];
    await Promise.all(order.map((c, idx) => supabase.from("collections").update({ position: idx }).eq("id", c.id)));
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Library</h1>
        <p className="text-sm text-muted">
          Collections of texts. Order matters: new cards arrive from the top collection first.
        </p>
      </div>
      <ErrorNote message={err} />
      <PathGrid />
      <div className="grid gap-3">
        {rows?.map((c, i) => {
          const studied = c.texts.filter((t) => t.status !== "new").length;
          const memorized = c.texts.filter((t) => t.status === "memorized").length;
          return (
            <div key={c.id} className="panel flex items-center gap-3">
              <div className="flex flex-col">
                <button className="text-xs text-muted hover:text-foreground" onClick={() => move(i, -1)} aria-label="Move up">▲</button>
                <button className="text-xs text-muted hover:text-foreground" onClick={() => move(i, 1)} aria-label="Move down">▼</button>
              </div>
              <Link href={`/library/${c.id}`} className="flex-1">
                <div className="font-medium">
                  {c.title} {c.kind === "writing" && <span className="chip ml-1">writing</span>}
                </div>
                <div className="text-sm text-muted">
                  {c.texts.length} texts · {studied} studied · {memorized} memorized
                </div>
              </Link>
            </div>
          );
        })}
        {rows && rows.length === 0 && <p className="text-sm text-muted">No collections yet.</p>}
      </div>
      <form onSubmit={create} className="flex gap-2">
        <input className="input" placeholder="New collection, e.g. “Colloquial Norwegian” or “Skam scenes”" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn btn-primary shrink-0">Add</button>
      </form>
    </div>
  );
}
