"use client";

import { Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { Speakers, type ExerciseProps } from "@/components/learn/parts";
import { ErrorNote, errText, Loading, NATIVE, Sheet } from "@/components/ui";
import { useApp } from "@/components/AppShell";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import type { Fixed } from "@/lib/ready";

/** What is written isn't what is said, or doesn't mean that: put it right without leaving where you are. */
export default function FixLine({ s, sentences, player, onSave, onClose, removable = false }: Pick<ExerciseProps, "s" | "sentences" | "player"> & {
  onSave: (now: Fixed) => Promise<void>;
  onClose: () => void;
  removable?: boolean;
}) {
  const t = useT();
  const { langs } = useApp();
  const [content, setContent] = useState(sentences[s].content);
  const [translation, setTranslation] = useState(sentences[s].translation ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save(now: Fixed) {
    setErr(null);
    setBusy(true);
    try {
      await onSave(now);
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
        <textarea {...NATIVE} rows={2} className="input resize-none text-center text-xl font-bold" aria-label={t("text.text")}
          lang={langs.targetCode} dir={textDir(langs.targetCode)} value={content} onChange={(e) => setContent(e.target.value)} />
        <label className="block">
          <span className="label text-center">{t("translation")}</span>
          <textarea rows={2} className="input resize-none text-center" lang={langs.baseCode} dir={textDir(langs.baseCode)}
            value={translation} onChange={(e) => setTranslation(e.target.value)} />
        </label>
        <ErrorNote message={err} />
        {busy ? <Loading label={t("busy.saving")} /> : <button className="btn btn-primary btn-big" disabled={!content.trim()} onClick={() => save({ content, translation })}><Check className="size-6" strokeWidth={3} /> {t("save")}</button>}
        {removable && sentences.length > 1 && !busy && (
          <button className="btn btn-ghost w-full text-danger" onClick={() => confirm(t("clip.removeAsk")) && void save({ content: "", translation: "" })}><Trash2 className="size-5" /> {t("clip.remove")}</button>
        )}
      </div>
    </Sheet>
  );
}
