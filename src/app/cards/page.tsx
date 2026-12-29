"use client";

import { useQuery } from "@tanstack/react-query";
import { Layers, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import AddWord, { type Typed } from "@/components/AddWord";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, Loading, Sheet, TopBar } from "@/components/ui";
import WordRow from "@/components/WordRow";
import { useT, type Key } from "@/lib/i18n";
import { collectionQuery, strengthOf, type Kept } from "@/lib/items";
import { queueQuery } from "@/lib/srs";
import { lineOf } from "@/lib/voices";

/** Long lists come in pieces: nobody reads a thousand words in a row. */
const AT_ONCE = 60;

type Group = "all" | "new" | "learning" | "known" | "hard";
const GROUPS: { is: Group; label: Key; has: (i: Kept) => boolean }[] = [
  { is: "all", label: "cards.all", has: () => true },
  { is: "new", label: "cards.new", has: (i) => strengthOf(i).bars === 0 },
  { is: "learning", label: "cards.learning", has: (i) => strengthOf(i).bars === 1 },
  { is: "known", label: "cards.known", has: (i) => strengthOf(i).bars > 1 },
  { is: "hard", label: "cards.hard", has: (i) => strengthOf(i).hard },
];
/** Written without the accents or the capitals, it is found just the same. */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

/** All your words in one place, wherever they come from: what comes back today, and the whole collection. */
export default function CardsPage() {
  const t = useT();
  const { settings } = useApp();
  const queue = useQuery(queueQuery(settings));
  const { data: words, error, refetch } = useQuery(collectionQuery);
  const [group, setGroup] = useState<Group>("all");
  const [wanted, setWanted] = useState("");
  const [most, setMost] = useState(AT_ONCE);
  /** What is being added, if anything: it survives not being saved. */
  const [adding, setAdding] = useState<Typed | null>(null);

  const groups = useMemo(() => GROUPS.map((g) => ({ ...g, words: (words ?? []).filter(g.has) })).filter((g) => g.words.length), [words]);
  const shown = useMemo(() => {
    const of = groups.find((g) => g.is === group)?.words ?? words ?? [];
    const w = plain(wanted.trim());
    return w ? of.filter((i) => plain(i.target).includes(w) || plain(i.meaning).includes(w)) : of;
  }, [groups, group, words, wanted]);

  const today = queue.data && queue.data.due.length + queue.data.fresh.length;
  const more = queue.data?.more.length ?? 0;
  const count = today || more;
  return (
    <div className="space-y-4">
      <TopBar title={t("nav.cards")}
        action={<button className="btn btn-corner px-0" onClick={() => setAdding({ target: "", meaning: "" })} aria-label={t("cards.create")}><Plus className="size-8" strokeWidth={3} /></button>}
        main={count ? (
          <Link href="/learn?only=review&from=/cards" className="btn btn-primary btn-big min-h-18 min-w-0 flex-1 flex-col gap-0 text-xl">
            <span className="flex items-center gap-2"><Layers className="size-6" /> {t(today ? "step.review" : "cards.more")}</span>
            <span className="h-5 text-sm font-bold">{t("words", { n: count })}</span>
          </Link>
        ) : <span className="min-w-0 flex-1 text-center text-lg font-black">{queue.data && !!words?.length && t("summary.nothing")}</span>} />

      <p className="font-bold text-muted">{t(!words || words.length ? (queue.data && !today && more ? "cards.enough" : "cards.how") : "cards.none")}</p>
      {!words && (error ? <ErrorNote message={errText(error)} onRetry={() => void refetch()} /> : <Loading />)}

      {!!words?.length && (
        <>
          <label className="relative block">
            <Search className="absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
            <input type="search" className="input ps-11" placeholder={t("cards.search")} aria-label={t("cards.search")} value={wanted} onChange={(e) => { setWanted(e.target.value); setMost(AT_ONCE); }} />
          </label>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {groups.map((g) => (
              <button key={g.is} type="button" aria-pressed={group === g.is} onClick={() => { setGroup(g.is); setMost(AT_ONCE); }}
                className={`btn shrink-0 px-3.5 ${group === g.is ? "border-accent bg-accent-soft text-accent" : ""}`}>
                {t(g.label)} <span className="font-bold opacity-70">{g.words.length}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2">
            {shown.slice(0, most).map((i) => <WordRow key={i.id} item={i} line={lineOf(i)} from="/cards" />)}
          </div>
          {!shown.length && <p className="py-6 text-center font-bold text-muted">{t("cards.noneFound")}</p>}
          {shown.length > most && <button className="btn w-full" onClick={() => setMost(most + AT_ONCE)}>{t("more")}</button>}
        </>
      )}

      {adding && (
        <Sheet onClose={() => setAdding(null)}>
          <div className="space-y-4">
            <h2 className="h2">{t("cards.create")}</h2>
            <p className="font-bold text-muted">{t("cards.createHow")}</p>
            <AddWord typed={adding} onAdded={() => { setAdding(null); setGroup("all"); setWanted(""); }} onFailed={setAdding} />
          </div>
        </Sheet>
      )}
    </div>
  );
}
