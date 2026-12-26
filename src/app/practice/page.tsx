"use client";

import { Feather, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
import { ErrorNote, errText, TopBar } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { STEPS } from "@/lib/lesson";
import { buildQueue } from "@/lib/srs";
import { supabase, must } from "@/lib/supabase";
import type { TextStep } from "@/lib/types";

type Known = { id: string; text_steps: { step: TextStep; last_done_at: string }[] };

/** To go your own way: each tile is one kind of practice with what you know. */
export default function PracticePage() {
  const t = useT();
  const { settings } = useApp();
  const [cards, setCards] = useState<number | null>(null);
  const [known, setKnown] = useState<Known[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [queue, texts] = await Promise.all([
        buildQueue(settings),
        supabase.from("texts").select("id, text_steps(step, last_done_at)").not("first_studied_at", "is", null).limit(500),
      ]);
      setCards(queue.due.length + queue.fresh.length);
      setKnown(must(texts) as Known[]);
    } catch (e) {
      setErr(errText(e));
    }
  }, [settings]);
  useEffect(() => {
    void load();
  }, [load]);

  /** The text you have gone longest without practising in this way. */
  function rusty(step: TextStep): string | null {
    const last = (k: Known) => k.text_steps.find((s) => s.step === step)?.last_done_at ?? "";
    return [...known].sort((a, b) => last(a).localeCompare(last(b)))[0]?.id ?? null;
  }

  return (
    <div className="space-y-5">
      <TopBar title={t("nav.practice")} />
      <ErrorNote message={err} onRetry={load} />
      <div className="grid grid-cols-2 gap-3">
        <Tile {...STEP_LOOK.review} href={cards ? "/learn?only=review&from=/practice" : null} count={cards ?? undefined} />
        {STEPS.map((step) => {
          const id = rusty(step);
          return <Tile key={step} {...STEP_LOOK[step]} href={id && `/learn?text=${id}&step=${step}&from=/practice`} />;
        })}
        <Tile icon={Feather} label="practice.write" bg="bg-listen" href="/writing" wide />
      </div>
      {!known.length && !err && <p className="text-center font-bold text-muted">{t("practice.empty")}</p>}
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
