"use client";

import { Ear, Mic, Pause, Play, Trash2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import ItemEditor from "@/components/ItemEditor";
import { ErrorNote, errText, Loading, TopBar } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { deleteItem } from "@/lib/items";
import { formatInterval } from "@/lib/srs";
import { supabase, must } from "@/lib/supabase";
import type { CardRow, Item } from "@/lib/types";

export default function ItemPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<Item | null>(null);
  const [cards, setCards] = useState<CardRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);

  const load = useCallback(async () => {
    setErr(null);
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
    try {
      must(await supabase.from("cards").update({ suspended: !c.suspended }).eq("id", c.id));
      await load();
    } catch (e) {
      setErr(errText(e));
    }
  }

  async function remove() {
    if (!item || !confirm(t("card.deleteAsk", { word: item.target }))) return;
    try {
      await deleteItem(item);
      router.back();
    } catch (e) {
      setErr(errText(e));
    }
  }

  if (!item) return err ? <ErrorNote message={err} onRetry={load} /> : <Loading />;
  return (
    <div className="space-y-6">
      <TopBar title={item.target} back={item.text_id ? `/texts/${item.text_id}` : "/texts"}>
        <button className="btn btn-ghost btn-icon text-danger" onClick={remove} aria-label={t("delete")}><Trash2 className="size-6" /></button>
      </TopBar>
      <ItemEditor item={item} onChange={setItem} />
      <ErrorNote message={err} />
      <div className="grid grid-cols-1 gap-2">
        {cards.map((c) => (
          <div key={c.id} className={`panel flex items-center gap-3 py-2.5 ${c.suspended ? "opacity-60" : ""}`}>
            {c.direction === "recognition" ? <Ear className="size-6 shrink-0 text-listen" /> : <Mic className="size-6 shrink-0 text-produce" />}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-extrabold">{t(c.direction === "recognition" ? "card.recognition" : "card.production")}</span>
              <span className="text-sm text-muted">{c.state === 0 ? t("new") : t("card.next", { when: formatInterval(new Date(c.due).getTime() - loadedAt) })}</span>
            </span>
            <button className="btn btn-icon" onClick={() => toggleSuspend(c)} aria-label={t(c.suspended ? "card.resume" : "card.pause")}>
              {c.suspended ? <Play className="size-5 fill-current" /> : <Pause className="size-5 fill-current" />}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
