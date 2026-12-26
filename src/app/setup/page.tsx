"use client";

import { ArrowDown, KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import Parrot from "@/components/Parrot";
import { ErrorNote, errText } from "@/components/ui";
import UiLanguages from "@/components/UiLanguages";
import { useT, useUiLanguage } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/languages";
import { getApiKey, setApiKey } from "@/lib/openrouter";
import { supabase, must } from "@/lib/supabase";

export default function SetupPage() {
  const t = useT();
  const ui = useUiLanguage();
  const { profile, refreshProfile } = useApp();
  const router = useRouter();
  const [base, setBase] = useState(profile.base_language ?? (ui === "es" ? "es" : "en"));
  const [target, setTarget] = useState(profile.target_language ?? "");
  const [key, setKey] = useState(getApiKey() ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (key.trim() && !key.trim().startsWith("sk-")) return setErr(t("err.keyShape"));
    setBusy(true);
    setErr(null);
    try {
      setApiKey(key.trim() || null);
      const settings = ui === "es" ? { ...profile.settings, uiLanguage: "es" as const } : profile.settings;
      must(await supabase.from("profiles").update({ base_language: base, target_language: target, settings }).eq("id", profile.id));
      await refreshProfile();
      router.replace("/");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex min-h-dvh flex-col gap-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex justify-end"><UiLanguages /></div>
      <Parrot className="mx-auto size-28" mood="happy" />
      <div className="space-y-2">
        <label className="block text-center text-xl font-black" htmlFor="base">{t("setup.speak")}</label>
        <select id="base" className="input min-h-14 text-lg font-extrabold" value={base} onChange={(e) => setBase(e.target.value)}>
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
      </div>
      <ArrowDown className="mx-auto size-8 text-accent" strokeWidth={3} aria-hidden />
      <div className="space-y-2">
        <label className="block text-center text-xl font-black" htmlFor="target">{t("setup.learn")}</label>
        <select id="target" required className="input min-h-14 text-lg font-extrabold" value={target} onChange={(e) => setTarget(e.target.value)} disabled={!!profile.target_language}>
          <option value="">…</option>
          {LANGUAGES.filter((l) => l.code !== base).map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
        <p className="text-center text-sm text-muted">{t("setup.oneLanguage")}</p>
      </div>
      <details className="panel">
        <summary className="flex cursor-pointer items-center gap-2 font-extrabold text-muted"><KeyRound className="size-5" /> {t("key.optional")}</summary>
        <input className="input mt-3 font-mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-or-v1-…" aria-label={t("key.title")} autoComplete="off" />
        <p className="mt-2 text-sm text-muted">{t("key.what")}</p>
      </details>
      <ErrorNote message={err} />
      <button className="btn btn-primary btn-big mt-auto" disabled={busy || !target}>{t(busy ? "busy.saving" : "start")}</button>
    </form>
  );
}
