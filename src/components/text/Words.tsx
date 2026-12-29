"use client";

import { useQuery } from "@tanstack/react-query";
import { AudioLines, Sparkles } from "lucide-react";
import { useState } from "react";
import AddWord from "@/components/AddWord";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, Loading } from "@/components/ui";
import WordRow from "@/components/WordRow";
import { itemsQuery, voiceItems } from "@/lib/items";
import { useT } from "@/lib/i18n";
import { askForKey } from "@/lib/openrouter";
import { addWords } from "@/lib/ready";
import type { TextProps } from "./props";

/** The words of a text. They look after themselves: each comes back in the reviews when it is about to be forgotten. */
export default function Words({ text }: Pick<TextProps, "text">) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const { data: items, error } = useQuery(itemsQuery(text.id));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function run(label: string, job: () => Promise<unknown>) {
    if (!askForKey()) return;
    setErr(null);
    setBusy(label);
    await job().catch((e) => setErr(errText(e)));
    setBusy(null);
  }

  if (!items) return error ? <ErrorNote message={errText(error)} /> : <Loading />;
  const silent = items.filter((i) => !i.audio_path);
  return (
    <div className="space-y-4">
      <p className="text-center font-bold text-muted">{t("words.how")}</p>
      <div className="grid grid-cols-1 gap-2">
        {items.map((it) => {
          const from = text.sentences.find((s) => s.id === it.sentence_id);
          return <WordRow key={it.id} item={it} line={from && { ...from, media_path: text.media_path }} />;
        })}
      </div>

      {!items.length && <button className="btn w-full" onClick={() => run(t("busy.thinking"), () => addWords(text, { userId, settings, langs }))} disabled={!!busy}><Sparkles className="size-5 text-recite" /> {t("words.find")}</button>}
      {silent.length > 0 && (
        <button className="btn w-full" disabled={!!busy} onClick={() => run(t("busy.voice"), async () => {
          const failed = await voiceItems(userId, silent, settings, langs.targetCode);
          if (failed) setErr(t("err.noVoice", { n: failed }));
        })}><AudioLines className="size-5" /> {t("text.addVoice", { n: silent.length })}</button>
      )}
      {busy && <p role="status" className="text-center text-sm font-bold text-muted">{busy}</p>}
      <ErrorNote message={err} />
      <AddWord text={text} />
    </div>
  );
}
