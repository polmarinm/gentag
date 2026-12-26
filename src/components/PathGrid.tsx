"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, MediaImage } from "@/components/ui";
import { supabase, must } from "@/lib/supabase";
import type { CatalogText, TextRow } from "@/lib/types";

type Stop = Pick<CatalogText, "id" | "title" | "titles" | "level" | "cover_path" | "emoji"> & {
  mine: Pick<TextRow, "id" | "status">[];
};

/** Gentag's own texts, from the first greeting to the longest story. */
export default function PathGrid() {
  const { langs } = useApp();
  const router = useRouter();
  const [stops, setStops] = useState<Stop[] | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.from("catalog_texts").select("id, title, titles, level, cover_path, emoji, mine:texts(id, status)")
      .eq("language", langs.targetCode).order("position")
      .then((r) => alive && setStops(must(r) as Stop[]))
      .then(undefined, (e) => alive && setErr(errText(e)));
    return () => {
      alive = false;
    };
  }, [langs.targetCode]);

  async function open(s: Stop) {
    if (s.mine[0]) return router.push(`/texts/${s.mine[0].id}`);
    setErr(null);
    setOpening(s.id);
    try {
      router.push(`/texts/${must(await supabase.rpc("start_catalog_text", { p_catalog_text_id: s.id, p_base: langs.baseCode }))}`);
    } catch (e) {
      setErr(errText(e));
      setOpening(null);
    }
  }

  if (!stops?.length) return <ErrorNote message={err} />;
  return (
    <section className="space-y-3">
      <ErrorNote message={err} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stops.map((s) => {
          const status = s.mine[0]?.status;
          return (
            <button key={s.id} className={`panel space-y-2 p-2 text-start ${opening === s.id ? "animate-pulse" : ""}`} onClick={() => open(s)} disabled={!!opening}>
              <span className="relative block">
                {s.cover_path ? (
                  <MediaImage path={s.cover_path} alt="" className="aspect-square w-full" />
                ) : (
                  <span aria-hidden className="flex aspect-square w-full items-center justify-center rounded-lg bg-accent-soft text-6xl">{s.emoji}</span>
                )}
                {status && status !== "new" && (
                  <span aria-hidden className="absolute end-1 top-1 rounded-full bg-accent px-2 text-sm text-surface">{status === "memorized" ? "★" : "✓"}</span>
                )}
              </span>
              <span lang={langs.targetCode} className="block text-sm font-medium leading-5">{s.title}</span>
              <span className="block text-xs text-muted">{s.titles[langs.baseCode] ?? s.titles.en}</span>
              <span aria-label={`Level ${s.level} of 5`} className="block text-xs tracking-widest text-accent">
                {"●".repeat(s.level)}<span className="text-border">{"●".repeat(5 - s.level)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
