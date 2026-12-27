"use client";

import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, Loading, TopBar } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { supabase, must } from "@/lib/supabase";
import type { CatalogText } from "@/lib/types";

type Credited = Pick<CatalogText, "id" | "title" | "titles" | "source" | "source_url" | "license" | "credits">;

/** Where the stories and phrases come from, and who made them. Their licences ask for it, and so do good manners. */
export default function CreditsPage() {
  const t = useT();
  const { langs } = useApp();
  const [texts, setTexts] = useState<Credited[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    try {
      setTexts(must(await supabase.from("catalog_texts").select("id, title, titles, source, source_url, license, credits")
        .eq("language", langs.targetCode).eq("published", true).order("position")) as Credited[]);
    } catch (e) {
      setErr(errText(e));
    }
  }, [langs.targetCode]);
  useEffect(() => {
    void load();
  }, [load]);

  const sources = [...new Set(texts?.map((x) => x.source))];
  return (
    <div className="space-y-6">
      <TopBar title={t("credits.title")} back="/settings" />
      <ErrorNote message={err} onRetry={load} />
      {!texts && !err && <Loading />}
      {sources.map((source) => (
        <section key={source} className="space-y-2">
          <h2 className="h2">{source}</h2>
          <ul className="grid grid-cols-1 gap-2">
            {texts!.filter((x) => x.source === source).map((x) => (
              <li key={x.id} className="panel flex items-start gap-2 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-extrabold">{x.title}</p>
                  <p>{[x.credits.author, x.credits.illustrator, x.credits.translator, x.credits.translator_es].filter(Boolean).join(" · ")}</p>
                  <p className="text-muted">{x.license}{x.credits.changes ? ` · ${x.credits.changes}` : ""}</p>
                </div>
                {x.source_url && <a className="btn btn-ghost btn-icon shrink-0" href={x.source_url} target="_blank" rel="noreferrer" aria-label={x.source}><ExternalLink className="size-5" /></a>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {texts && (
        <section className="space-y-2 text-sm text-muted">
          <h2 className="h2 text-foreground">Gentag</h2>
          <p>{t("credits.voices")}</p>
          <p>ts-fsrs · Lucide · Nunito · Next.js · Supabase</p>
        </section>
      )}
    </div>
  );
}
