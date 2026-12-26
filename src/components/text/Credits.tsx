"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { CatalogText } from "@/lib/types";

/** Who made a story of the catalog. Its license asks for it, and so does good manners. */
export default function Credits({ id }: { id: string }) {
  const [t, setT] = useState<Pick<CatalogText, "source" | "source_url" | "license" | "credits"> | null>(null);
  useEffect(() => {
    let alive = true;
    void supabase.from("catalog_texts").select("source, source_url, license, credits").eq("id", id).maybeSingle()
      .then(({ data }) => alive && setT(data));
    return () => {
      alive = false;
    };
  }, [id]);
  if (!t) return null;
  const { author, illustrator, translator, translator_es, changes } = t.credits;
  const translators = [...new Set([translator, translator_es].filter(Boolean))].join(", ");
  return (
    <p className="border-t border-border pt-3 text-xs leading-5 text-muted">
      {[author && `✍️ ${author}`, illustrator && `🎨 ${illustrator}`, translators && `🌍 ${translators}`].filter(Boolean).join(" · ")}
      <br />
      {t.source_url ? <a className="underline" href={t.source_url} target="_blank" rel="noreferrer">{t.source}</a> : t.source} · {t.license}
      {changes && <> · {changes}</>}
    </p>
  );
}
