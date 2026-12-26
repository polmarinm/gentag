"use client";

import { Check, ChevronDown, Copy, Ticket } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, TopBar } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/languages";
import { getApiKey, listModels, setApiKey } from "@/lib/openrouter";
import { resolveSettings, type MnemonicMode, type Settings } from "@/lib/settings";
import { supabase, must } from "@/lib/supabase";

type Invite = { code: string; uses_left: number; created_at: string };
type Models = Settings["models"];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  );
}

const MNEMONICS: { mode: MnemonicMode; label: Key }[] = [
  { mode: "leeches", label: "mnemonics.leeches" },
  { mode: "full", label: "mnemonics.full" },
  { mode: "off", label: "mnemonics.off" },
];

const MODEL_FIELDS: { key: Exclude<keyof Models, "ttsVoice">; label: Key; list?: "image" | "transcription" | "speech" }[] = [
  { key: "chat", label: "models.chat" },
  { key: "vision", label: "models.vision" },
  { key: "image", label: "models.image", list: "image" },
  { key: "stt", label: "models.stt", list: "transcription" },
  { key: "tts", label: "models.tts", list: "speech" },
];

export default function SettingsPage() {
  const t = useT();
  const { settings, saveSettings, profile, refreshProfile, langs } = useApp();
  const [s, setS] = useState<Settings>(settings);
  const [key, setKey] = useState(getApiKey() ?? "");
  const [base, setBase] = useState(profile.base_language ?? "en");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const change = (next: Partial<Settings>) => {
    setSaved(false);
    setS((x) => ({ ...x, ...next }));
  };
  const setModel = (k: keyof Models, v: string) => change({ models: { ...s.models, [k]: v } });

  async function save() {
    if (key.trim() && !key.trim().startsWith("sk-")) return setErr(t("err.keyShape"));
    setErr(null);
    setBusy(true);
    try {
      setApiKey(key.trim() || null);
      // The app's own language is chosen elsewhere: don't undo it from here.
      await saveSettings({ ...s, uiLanguage: settings.uiLanguage });
      if (base !== profile.base_language) {
        must(await supabase.from("profiles").update({ base_language: base }).eq("id", profile.id));
        await refreshProfile();
      }
      setSaved(true);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <TopBar title={t("me.settings")} back="/me" />

      <Field label={t("key.title")} hint={t("key.what")}>
        <input className="input font-mono" value={key} onChange={(e) => { setKey(e.target.value); setSaved(false); }} placeholder="sk-or-v1-…" autoComplete="off" />
      </Field>
      <Field label={t("setup.speak")}>
        <select className="input" value={base} onChange={(e) => { setBase(e.target.value); setSaved(false); }}>
          {LANGUAGES.filter((l) => l.code !== langs.targetCode).map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
      </Field>
      <Field label={t("newPerDay")} hint={t("newPerDay.hint")}>
        <input className="input" type="number" inputMode="numeric" min={0} max={100} value={s.newCardsPerDay} onChange={(e) => change({ newCardsPerDay: Number(e.target.value) })} />
      </Field>
      <div>
        <span className="label">{t("mnemonics")}</span>
        <div className="grid gap-2" role="group" aria-label={t("mnemonics")}>
          {MNEMONICS.map(({ mode, label }) => (
            <button key={mode} onClick={() => change({ mnemonicMode: mode })} aria-pressed={s.mnemonicMode === mode}
              className={`btn justify-between ${s.mnemonicMode === mode ? "border-accent bg-accent-soft" : ""}`}>
              {t(label)} {s.mnemonicMode === mode && <Check className="size-5 text-accent" strokeWidth={3.5} />}
            </button>
          ))}
        </div>
      </div>

      <details className="panel group">
        <summary className="flex cursor-pointer items-center justify-between font-extrabold">{t("advanced")} <ChevronDown className="size-5 text-muted transition group-open:rotate-180" /></summary>
        <div className="mt-4 space-y-5">
          <Field label={t("imageStyle")}>
            <textarea className="input min-h-24" value={s.imageStylePrompt} onChange={(e) => change({ imageStylePrompt: e.target.value })} />
          </Field>
          <Field label={t("productionAfter")} hint={t("productionAfter.hint")}>
            <input className="input" type="number" inputMode="numeric" min={1} max={30} value={s.productionUnlockDays} onChange={(e) => change({ productionUnlockDays: Number(e.target.value) })} />
          </Field>
          <ModelFields models={s.models} onChange={setModel} />
          <button className="btn w-full" onClick={() => change({ models: resolveSettings({ ...profile, settings: null }).models })}>{t("models.reset")}</button>
        </div>
      </details>

      <ErrorNote message={err} />
      <button className="btn btn-primary btn-big" onClick={save} disabled={busy}>
        {saved ? <><Check className="size-6" strokeWidth={3.5} /> {t("saved")}</> : t(busy ? "busy.saving" : "save")}
      </button>

      {profile.is_owner && <Invites />}
    </div>
  );
}

function ModelFields({ models, onChange }: { models: Models; onChange: (k: keyof Models, v: string) => void }) {
  const t = useT();
  const [lists, setLists] = useState<Record<string, { id: string; voices: string[] }[]>>({});
  useEffect(() => {
    let alive = true;
    for (const kind of ["speech", "transcription", "image"] as const)
      void listModels(kind).then((l) => alive && setLists((x) => ({ ...x, [kind]: l })), () => {});
    return () => {
      alive = false;
    };
  }, []);
  const voices = lists.speech?.find((m) => m.id === models.tts)?.voices ?? [];
  return (
    <>
      {MODEL_FIELDS.map(({ key, label, list }) => (
        <Field key={key} label={t(label)}>
          <input className="input font-mono" list={list && `${list}-models`} value={models[key]} onChange={(e) => onChange(key, e.target.value)} autoComplete="off" autoCapitalize="off" />
          {list && <datalist id={`${list}-models`}>{(lists[list] ?? []).map((m) => <option key={m.id} value={m.id} />)}</datalist>}
        </Field>
      ))}
      <Field label={t("models.voice")}>
        {voices.length ? (
          <select className="input" value={models.ttsVoice} onChange={(e) => onChange("ttsVoice", e.target.value)}>
            {!voices.includes(models.ttsVoice) && <option value={models.ttsVoice}>{models.ttsVoice || "–"}</option>}
            {voices.map((v) => <option key={v}>{v}</option>)}
          </select>
        ) : (
          <input className="input font-mono" value={models.ttsVoice} onChange={(e) => onChange("ttsVoice", e.target.value)} />
        )}
      </Field>
    </>
  );
}

/** Only for whoever runs this Gentag: how others get in. */
function Invites() {
  const t = useT();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [uses, setUses] = useState(1);
  const [copied, setCopied] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setInvites(must(await supabase.from("invite_codes").select("*").order("created_at", { ascending: false })) as Invite[]);
    } catch (e) {
      setErr(errText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    setErr(null);
    try {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
      must(await supabase.from("invite_codes").insert({ code, uses_left: uses }));
      await load();
    } catch (e) {
      setErr(errText(e));
    }
  }

  return (
    <section className="space-y-3 border-t-2 border-border pt-6">
      <h2 className="h2 flex items-center gap-2"><Ticket className="size-6 text-accent" /> {t("invites")}</h2>
      <p className="text-sm text-muted">{t("invites.what")}</p>
      <div className="flex gap-2">
        <select className="input w-auto" aria-label={t("invites.people", { n: 2 })} value={uses} onChange={(e) => setUses(Number(e.target.value))}>
          {[1, 2, 5, 10].map((n) => <option key={n} value={n}>{t("invites.people", { n })}</option>)}
        </select>
        <button className="btn flex-1" onClick={create}>{t("invites.new")}</button>
      </div>
      <ErrorNote message={err} />
      <ul className="grid gap-2">
        {invites.map((i) => (
          <li key={i.code} className={`panel flex items-center gap-3 py-2 ${i.uses_left ? "" : "opacity-50"}`}>
            <code className="text-lg font-bold tracking-widest">{i.code}</code>
            <span className="flex-1 text-sm text-muted">{t("invites.left", { n: i.uses_left })}</span>
            <button className="btn btn-ghost btn-icon" aria-label={t("copy")} onClick={() => void navigator.clipboard?.writeText(i.code).then(() => setCopied(i.code), () => {})}>
              {copied === i.code ? <Check className="size-5 text-accent" strokeWidth={3.5} /> : <Copy className="size-5" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
