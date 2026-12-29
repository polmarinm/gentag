"use client";

import { Images, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, FileInput, NATIVE } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { addWord } from "@/lib/items";
import { notify } from "@/lib/notice";
import type { TextWithSentences } from "@/lib/types";

export type Typed = { target: string; meaning: string };
const NOTHING: Typed = { target: "", meaning: "" };

/** A word written by hand, with one of your photos if you want. Without a `text` it is a loose one. */
export default function AddWord({ text = null, typed = NOTHING, onAdded, onFailed }: {
  text?: TextWithSentences | null;
  /** What was already written. */
  typed?: Typed;
  /** It is in the list; it is saved behind. */
  onAdded?: () => void;
  /** It couldn't be saved: here is what was written, so that it isn't lost. */
  onFailed?: (typed: Typed) => void;
}) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const [{ target, meaning }, setTyped] = useState(typed);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);
  const [err, setErr] = useState<string | null>(null);

  function add() {
    const word = { target: target.trim(), meaning: meaning.trim() };
    if (!word.target || !word.meaning) return;
    setErr(null);
    // Ready for the next one: this one is already in the list.
    setTyped(NOTHING);
    setPhoto(null);
    onAdded?.();
    const failed = (e: unknown) => (onFailed ? notify(errText(e)) : setErr(errText(e)));
    // The word is already saved: if only the photo fails, it isn't written again.
    addWord(userId, text, word, photo?.file ?? null, settings, langs.targetCode, failed).catch((e) => {
      failed(e);
      if (onFailed) return onFailed(word);
      setTyped((now) => ({ target: now.target || word.target, meaning: now.meaning || word.meaning }));
    });
  }

  return (
    <form className="grid grid-cols-1 gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <ErrorNote message={err} />
      <div className="grid grid-cols-2 gap-2">
        <input {...NATIVE} className="input" lang={langs.targetCode} placeholder={langs.targetNative} aria-label={langs.targetNative} value={target} onChange={(e) => setTyped({ target: e.target.value, meaning })} />
        <input className="input" placeholder={langs.baseNative} aria-label={langs.baseNative} value={meaning} onChange={(e) => setTyped({ target, meaning: e.target.value })} />
      </div>
      <div className="flex gap-2">
        <label className="btn btn-icon relative cursor-pointer overflow-hidden" title={t("picture.add")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo ? <img src={photo.url} alt="" className="absolute inset-0 size-full object-cover" /> : <Images className="size-6" aria-hidden />}
          <span className="sr-only">{t("picture.add")}</span>
          <FileInput accept="image/*" onFile={(file) => setPhoto({ file, url: URL.createObjectURL(file) })} />
        </label>
        <button className="btn flex-1" disabled={!target.trim() || !meaning.trim()}><Plus className="size-5" /> {t("words.add")}</button>
      </div>
    </form>
  );
}
