"use client";

import { setUiLanguage, useT, useUiLanguage, type UiLanguage } from "@/lib/i18n";

/** The language of the app itself. */
export default function UiLanguages({ onChange }: { onChange?: (l: UiLanguage) => void }) {
  const t = useT();
  const shown = useUiLanguage();
  return (
    <div className="flex rounded-2xl border-2 border-border p-0.5" role="group" aria-label={t("uiLanguage")}>
      {(["en", "es"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={shown === l}
          onClick={() => {
            setUiLanguage(l);
            onChange?.(l);
          }}
          className={`min-h-10 rounded-xl px-3 text-sm font-black uppercase ${shown === l ? "bg-accent text-on-accent" : "text-muted"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}
