"use client";

import { useQuery } from "@tanstack/react-query";
import { Ear, Mic, Pause, Play, Trash2 } from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import ItemEditor from "@/components/ItemEditor";
import { ErrorNote, errText, Loading, TopBar } from "@/components/ui";
import { cache, keys, optimistic } from "@/lib/cache";
import { useT } from "@/lib/i18n";
import { notify } from "@/lib/notice";
import { deleteItem } from "@/lib/items";
import { formatInterval, WITH_SENTENCE, type QueueCard } from "@/lib/srs";
import { supabase, must } from "@/lib/supabase";
import type { CardRow, Item } from "@/lib/types";

/** As it is in the list of its text, until the database answers. */
const listed = (id: string) => cache.getQueriesData<QueueCard["item"][]>({ queryKey: ["items"] }).flatMap(([, all]) => all ?? []).find((i) => i.id === id);

export default function ItemPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  /** Opened from the collection, it goes back to it. */
  const fromCards = useSearchParams().get("from") === "/cards";
  const { data: item, error, refetch } = useQuery({ queryKey: keys.item(id), initialData: () => listed(id), initialDataUpdatedAt: 0, queryFn: async () => must(await supabase.from("items").select(WITH_SENTENCE).eq("id", id).single()) as QueueCard["item"] });
  const cardsKey = ["cards", id];
  const { data: cards = [], dataUpdatedAt: loadedAt } = useQuery({ queryKey: cardsKey, queryFn: async () => must(await supabase.from("cards").select("*").eq("item_id", id).order("direction", { ascending: false })) as CardRow[] });
  const [err, setErr] = useState<string | null>(null);

  function toggleSuspend(c: CardRow) {
    setErr(null);
    optimistic([cardsKey, keys.queue],
      () => cache.setQueryData<CardRow[]>(cardsKey, (all) => all?.map((x) => (x.id === c.id ? { ...x, suspended: !c.suspended } : x))),
      async () => void must(await supabase.from("cards").update({ suspended: !c.suspended }).eq("id", c.id)),
    ).catch((e) => setErr(errText(e)));
  }

  function remove(item: Item) {
    if (!confirm(t("card.deleteAsk", { word: item.target }))) return;
    router.back();
    const without = <I extends { id: string }>(all: I[] | undefined) => all?.filter((i) => i.id !== id);
    optimistic([["items"], keys.queue], () => cache.setQueriesData<Item[]>({ queryKey: ["items"] }, without), () => deleteItem(item))
      .catch((e) => notify(errText(e)));
  }

  if (!item) return error ? <ErrorNote message={errText(error)} onRetry={() => void refetch()} /> : <Loading />;
  return (
    <div className="space-y-6">
      <TopBar title={item.target} back={item.text_id && !fromCards ? `/texts/${item.text_id}` : "/cards"}
        action={<button className="btn btn-corner px-0 text-danger" onClick={() => remove(item)} aria-label={t("delete")}><Trash2 className="size-6" /></button>} />
      <ItemEditor item={item} onChange={(i) => cache.setQueryData(keys.item(id), i)} />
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
