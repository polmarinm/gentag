"use client";

import { useQuery } from "@tanstack/react-query";
import { Feather, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
import { ErrorNote, errText, TopBar } from "@/components/ui";
import { keys } from "@/lib/cache";
import { useT, type Key } from "@/lib/i18n";
import { STEPS } from "@/lib/lesson";
import { queueQuery } from "@/lib/srs";
import { supabase, must } from "@/lib/supabase";
import type { TextStep } from "@/lib/types";

type Known = { id: string; text_steps: { step: TextStep; last_done_at: string }[]; waiting: { id: string }[] };

const knownQuery = {
  queryKey: keys.known,
  queryFn: async () => {
    // With what you know: a long text you are half-way through still has sentences you haven't seen.
    const begun = must(await supabase.from("texts").select("id, text_steps(step, last_done_at), waiting:sentences(id)").not("first_studied_at", "is", null)
      .is("waiting.studied_at", null).limit(1, { referencedTable: "waiting" }).limit(500)) as Known[];
    return begun.filter((x) => !x.waiting.length);
  },
};

/** To go your own way: each tile is one kind of practice with what you know. */
export default function PracticePage() {
  const t = useT();
  const { settings } = useApp();
  const queue = useQuery(queueQuery(settings));
  const texts = useQuery(knownQuery);
  const cards = queue.data && queue.data.due.length + queue.data.fresh.length;
  const some = !!cards || !!queue.data?.more.length;
  const known = texts.data ?? [];
  const failed = (!queue.data && queue.error) || (!texts.data && texts.error);

  /** The text you have gone longest without practising in this way. */
  function rusty(step: TextStep): string | null {
    const last = (k: Known) => k.text_steps.filter((s) => s.step === step).map((s) => s.last_done_at).sort().at(-1) ?? "";
    return [...known].sort((a, b) => last(a).localeCompare(last(b)))[0]?.id ?? null;
  }

  return (
    <div className="space-y-5">
      <TopBar title={t("nav.practice")} back="/me" />
      <ErrorNote message={failed ? errText(failed) : null} onRetry={() => { void queue.refetch(); void texts.refetch(); }} />
      <div className="grid grid-cols-2 gap-3">
        <Tile {...STEP_LOOK.review} href={some ? "/learn?only=review&from=/practice" : null} count={cards} />
        {STEPS.map((step) => {
          const id = rusty(step);
          return <Tile key={step} {...STEP_LOOK[step]} href={id && `/learn?text=${id}&step=${step}&from=/practice`} />;
        })}
        <Tile icon={Feather} label="practice.write" bg="bg-listen" href="/writing" wide />
      </div>
      {texts.data && !known.length && <p className="text-center font-bold text-muted">{t("practice.empty")}</p>}
    </div>
  );
}

function Tile({ icon: Icon, label, bg, href, count, wide = false }: { icon: LucideIcon; label: Key; bg: string; href: string | null; count?: number; wide?: boolean }) {
  const t = useT();
  const inside = (
    <>
      <span className={`relative flex size-16 items-center justify-center rounded-3xl text-white ${bg}`}>
        <Icon className="size-9" strokeWidth={2.4} />
        {!!count && <span className="absolute -end-3 -top-2 min-w-8 rounded-full border-4 border-surface bg-danger px-1 text-center text-sm font-black">{count > 99 ? "99+" : count}</span>}
      </span>
      <span className="text-base">{t(label)}</span>
    </>
  );
  const cls = `btn flex-col gap-3 py-6 ${wide ? "col-span-2" : ""}`;
  return href ? <Link href={href} className={cls}>{inside}</Link> : <button className={cls} disabled>{inside}</button>;
}
