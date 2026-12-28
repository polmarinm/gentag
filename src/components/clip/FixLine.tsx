"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { Speakers, type ExerciseProps } from "@/components/learn/parts";
import { ErrorNote, errText, Loading, NATIVE, Sheet } from "@/components/ui";
import { useApp } from "@/components/AppShell";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";

/** What is written isn't what is said: put it right without leaving where you are. */
export default function FixLine({ s, sentences, player, onSave, onClose }: Pick<ExerciseProps, "s" | "sentences" | "player"> & {
  onSave: (content: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const { langs } = useApp();
  const [content, setContent] = useState(sentences[s].content);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    if (content.trim() === sentences[s].content) return onClose();
    setErr(null);
    setBusy(true);
    try {
      await onSave(content);
      onClose();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="space-y-4">
        <h2 className="text-center text-2xl font-black">{t("clip.fix")}</h2>
        <Speakers s={s} sentences={sentences} player={player} />
        <textarea {...NATIVE} rows={3} className="input resize-none text-center text-xl font-bold" aria-label={t("clip.fix")}
          lang={langs.targetCode} dir={textDir(langs.targetCode)} value={content} onChange={(e) => setContent(e.target.value)} />
        <ErrorNote message={err} />
        {busy ? <Loading label={t("busy.saving")} /> : <button className="btn btn-primary btn-big" disabled={!content.trim()} onClick={save}><Check className="size-6" strokeWidth={3} /> {t("save")}</button>}
      </div>
    </Sheet>
  );
}
