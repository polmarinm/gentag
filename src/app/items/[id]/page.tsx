"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ItemEditor from "@/components/ItemEditor";
import { ErrorNote, errText } from "@/components/ui";
import { deleteItem } from "@/lib/items";
import { formatInterval } from "@/lib/srs";
import { supabase, must } from "@/lib/supabase";
import type { CardRow, Item } from "@/lib/types";

const STATE = ["new", "learning", "review", "relearning"];

export default function ItemPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<Item | null>(null);
  const [cards, setCards] = useState<CardRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);

  const load = useCallback(async () => {
    try {
      setItem(must(await supabase.from("items").select("*").eq("id", id).single()) as Item);
      setCards(must(await supabase.from("cards").select("*").eq("item_id", id).order("direction", { ascending: false })) as CardRow[]);
      setLoadedAt(Date.now());
    } catch (e) {
      setErr(errText(e));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function toggleSuspend(c: CardRow) {
    await supabase.from("cards").update({ suspended: !c.suspended }).eq("id", c.id);
    await load();
  }

  async function remove() {
    if (!item || !confirm(`Delete “${item.target}” and its cards' history?`)) return;
    await deleteItem(item);
    router.back();
  }

  if (!item) return <ErrorNote message={err} />;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-start justify-between">
        <div>
          {item.text_id && <Link href={`/texts/${item.text_id}`} className="text-sm text-muted hover:text-foreground">← Text</Link>}
          <h1 className="h1">{item.target}</h1>
        </div>
        <button className="btn btn-danger" onClick={remove}>Delete</button>
      </div>
      <ItemEditor item={item} onChange={setItem} />
      <div>
        <p className="label">Cards</p>
        <div className="grid gap-2">
          {cards.map((c) => (
            <div key={c.id} className="panel flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="font-medium">{c.direction}</span>
              <span className="text-muted">
                {STATE[c.state]} · {c.reps} reviews · {c.lapses} lapses
                {c.state !== 0 && ` · next in ${formatInterval(new Date(c.due).getTime() - loadedAt)}`}
              </span>
              <button className="btn btn-ghost" onClick={() => toggleSuspend(c)}>{c.suspended ? "Unsuspend" : "Suspend"}</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
