"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Plus, Star } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/components/AppShell";
import NoTexts from "@/components/NoTexts";
import { StepRing } from "@/components/steps";
import { ErrorNote, errText, Loading, MediaImage, TopBar } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { FACE, isDone, ownQuery, type Mine } from "@/lib/path";

/** What you have brought. Gentag's own texts are in the path. */
export default function MinePage() {
  const t = useT();
  const { data: mine, error, refetch } = useQuery(ownQuery);
  return (
    <div className="space-y-5">
      <TopBar title={t("nav.mine")} main={<Link href="/texts/new" className="btn btn-primary btn-big min-w-0 flex-1 text-xl"><Plus className="size-7" strokeWidth={3} /> {t("texts.add")}</Link>} />
      {!mine && (error ? <ErrorNote message={errText(error)} onRetry={() => void refetch()} /> : <Loading />)}
      {mine?.length === 0 && <NoTexts />}
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5">
        {mine?.map((x) => <li key={x.id}><Link href={`/texts/${x.id}`}><Tile {...x} /></Link></li>)}
      </ul>
    </div>
  );
}

function Tile({ title, cover, source_type, progress }: Mine) {
  const { langs } = useApp();
  return (
    <span className="block space-y-1.5">
      <span className="relative block">
        {cover ? (
          <MediaImage lazy path={cover} alt="" className="aspect-square w-full border-2 border-border bg-white" />
        ) : (
          <span aria-hidden className="flex aspect-square w-full items-center justify-center rounded-2xl bg-accent-soft text-6xl">{FACE[source_type]}</span>
        )}
        <span className="absolute end-2 top-2 flex size-11 items-center justify-center rounded-full bg-background">
          <StepRing progress={progress} />
          {isDone(progress) && (progress.whole.recite ? <Star className="size-5 fill-current text-recite" /> : <Check className="size-5 text-accent" strokeWidth={4} />)}
        </span>
      </span>
      <span lang={langs.targetCode} dir={textDir(langs.targetCode)} className="block font-extrabold leading-tight">{title}</span>
    </span>
  );
}
