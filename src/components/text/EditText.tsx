"use client";

import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import { useDraft } from "@/lib/drafts";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { editableContent, editText } from "@/lib/texts";
import type { TextWithSentences } from "@/lib/types";

/** Edits a text keeping its line breaks. Unsaved changes survive closing the app. */
export default function EditText({ text, onSaved, onClose }: {
  text: TextWithSentences;
  onSaved: (t: TextWithSentences) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { langs } = useApp();
  const [title, setTitle, clearTitle] = useDraft(`edit-title.${text.id}`, text.title);
  const [content, setContent, clearContent] = useDraft(`edit.${text.id}`, editableContent(text, langs.targetCode));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function close() {
    clearTitle();
    clearContent();
    onClose();
  }

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const saved = await editText(text, title, content, langs.targetCode);
      onSaved(saved);
      close();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">{t("text.title")}</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">{t("text.text")}</span>
        <textarea
          className="input min-h-60 leading-7"
          dir={textDir(langs.targetCode)}
          lang={langs.targetCode}
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
      </label>
      <p className="text-sm text-muted">{t("text.editNote")}</p>
      <ErrorNote message={err} />
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={save} disabled={busy || !title.trim() || !content.trim()}>{t(busy ? "busy.saving" : "save")}</button>
        <button className="btn btn-ghost" onClick={close} disabled={busy}>{t("cancel")}</button>
      </div>
    </div>
  );
}
