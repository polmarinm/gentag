"use client";

import { Check, Plus, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import NoTexts from "@/components/NoTexts";
import { ErrorNote, errText, Loading, MediaImage, TopBar } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { coverOf, FACE, isDone, loadPath, openStop, ownTexts, withPending, type Covered, type Steps, type Stop } from "@/lib/path";
import { must } from "@/lib/supabase";
import type { TextRow, TextStep } from "@/lib/types";

type Mine = Pick<TextRow, "id" | "title" | "source_type" | "status"> & { steps: Steps; cover: string | null };

/** Yours first, then Gentag's. */
export default function TextsPage() {
  const t = useT();
  const { langs } = useApp();
  const router = useRouter();
  const [mine, setMine] = useState<Mine[] | null>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [opening, setOpening] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  /** Changing language starts another load: the slower one must not have the last word. */
  const turn = useRef(0);
  const load = useCallback(async () => {
    const now = ++turn.current;
    setErr(null);
    setOpening(false);
    try {
      const [own, path] = await Promise.all([
        ownTexts().order("created_at", { ascending: false }),
        loadPath(langs),
      ]);
      if (now !== turn.current) return;
      const rows = must(own) as (Omit<Mine, "steps" | "cover"> & Covered & { text_steps: { step: TextStep }[] })[];
      setMine(rows.map(({ text_steps, sentences, ...x }) => ({ ...x, cover: coverOf({ sentences }), steps: withPending(x.id, text_steps.map((s) => s.step)) })));
      setStops(path.filter((s) => !s.own));
    } catch (e) {
      if (now === turn.current) setErr(errText(e));
    }
  }, [langs]);
  useEffect(() => {
    void load();
  }, [load]);

  async function open(stop: Stop) {
    setOpening(true);
    try {
      router.push(`/texts/${await openStop(stop, langs)}`);
    } catch (e) {
      setErr(errText(e));
      setOpening(false);
    }
  }

  return (
    <div className="space-y-5">
      <TopBar title={t("nav.texts")} action={<Link href="/texts/new" className="btn btn-primary btn-corner size-16 px-0" aria-label={t("texts.add")}><Plus className="size-9" strokeWidth={3} /></Link>} />
      <ErrorNote message={err} onRetry={load} />
      {!mine && !err && <Loading />}
      {mine?.length === 0 && !stops.length && (
        <>
          <NoTexts />
          <Link href="/texts/new" className="btn btn-primary btn-big"><Plus className="size-7" strokeWidth={3} /> {t("texts.add")}</Link>
        </>
      )}
      {!!mine?.length && (
        <section className="space-y-3">
          <h2 className="h2">{t("texts.mine")}</h2>
          <Grid>
            {mine.map((x) => (
              <Link key={x.id} href={`/texts/${x.id}`}><Tile title={x.title} cover={x.cover} emoji={FACE[x.source_type]} steps={x.steps} /></Link>
            ))}
          </Grid>
        </section>
      )}
      {!!stops.length && (
        <section className="space-y-3">
          {!!mine?.length && <h2 className="h2">Gentag</h2>}
          <Grid>
            {stops.map((s) => (
              <button key={s.id} onClick={() => open(s)} disabled={opening} className="text-start">
                <Tile title={s.title} sub={s.titles[langs.baseCode] ?? s.titles.en} cover={s.cover_path} emoji={s.emoji} steps={s.steps} />
              </button>
            ))}
          </Grid>
        </section>
      )}
    </div>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-x-3 gap-y-5">{children}</div>;

function Tile({ title, sub, cover, emoji, steps }: { title: string; sub?: string; cover?: string | null; emoji: string | null; steps: Steps }) {
  const { langs } = useApp();
  return (
    <span className="block space-y-1.5">
      <span className="relative block">
        {cover ? (
          <MediaImage lazy path={cover} alt="" className="aspect-square w-full border-2 border-border bg-white" />
        ) : (
          <span aria-hidden className="flex aspect-square w-full items-center justify-center rounded-2xl bg-accent-soft text-6xl">{emoji}</span>
        )}
        {isDone(steps) && (
          <span className={`absolute end-2 top-2 flex size-8 items-center justify-center rounded-full text-surface ${steps.recite ? "bg-recite" : "bg-accent"}`}>
            {steps.recite ? <Star className="size-4 fill-current" /> : <Check className="size-5" strokeWidth={4} />}
          </span>
        )}
      </span>
      <span lang={langs.targetCode} dir={textDir(langs.targetCode)} className="block font-extrabold leading-tight">{title}</span>
      {sub && <span className="block text-sm leading-tight text-muted">{sub}</span>}
    </span>
  );
}
