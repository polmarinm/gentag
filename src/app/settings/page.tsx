"use client";

import { Check, ChevronDown, Copy, LoaderCircle, Minus, Plus, Ticket } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiStatus } from "@/components/Ai";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, Switch, TopBar } from "@/components/ui";
import { consent } from "@/lib/consent";
import { useT, type Key } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/languages";
import { listModels } from "@/lib/openrouter";
import { resolveSettings, type MnemonicMode, type Settings } from "@/lib/settings";
import { supabase, must } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import type { VoiceChoice } from "@/lib/voices";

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

const VOICES: { choice: VoiceChoice; face: string; label: Key }[] = [
  { choice: "both", face: "👩👨", label: "voices.both" },
  { choice: "first", face: "👩", label: "voices.first" },
  { choice: "second", face: "👨", label: "voices.second" },
];

const MNEMONICS: { mode: MnemonicMode; label: Key }[] = [
  { mode: "leeches", label: "mnemonics.leeches" },
  { mode: "full", label: "mnemonics.full" },
  { mode: "off", label: "mnemonics.off" },
];

const MODEL_FIELDS: { key: Exclude<keyof Models, "ttsVoice" | "ttsVoice2">; label: Key; list?: "image" | "transcription" | "speech"; voice?: "ttsVoice" | "ttsVoice2" }[] = [
  { key: "chat", label: "models.chat" },
  { key: "vision", label: "models.vision" },
  { key: "image", label: "models.image", list: "image" },
  { key: "stt", label: "models.stt", list: "transcription" },
  { key: "tts", label: "models.tts", list: "speech", voice: "ttsVoice" },
  { key: "tts2", label: "models.tts2", list: "speech", voice: "ttsVoice2" },
];

/** A number you can set with the thumb. */
function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (n: number) => void }) {
  const t = useT();
  return (
    <span className="flex items-center gap-2">
      <button type="button" className="btn btn-icon" aria-label={t("less")} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus className="size-6" /></button>
      <output className="w-14 text-center text-2xl font-black tabular-nums">{value}</output>
      <button type="button" className="btn btn-icon" aria-label={t("more")} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="size-6" /></button>
    </span>
  );
}

/** Everything saves itself: there is no button to forget. */
export default function SettingsPage() {
  const t = useT();
  const { settings, saveSettings, profile, refreshProfile, langs } = useApp();
  // Only what you touch here, so as not to undo what changes elsewhere.
  const [edits, setEdits] = useState<Partial<Settings>>({});
  const s = { ...settings, ...edits };
  const [state, setState] = useState<"saving" | "saved" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const line = useRef(Promise.resolve());
  const latest = useRef(async () => {});
  useEffect(() => {
    latest.current = async () => {
      if (!Object.keys(edits).length) return;
      await saveSettings({ ...settings, ...edits });
      setEdits((now) => Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== edits[k as keyof Settings])));
    };
  });

  /** One at a time, so that the last thing you chose is the one that stays. */
  const run = useCallback((job: () => Promise<void>) => {
    setErr(null);
    setState("saving");
    line.current = line.current.then(job).then(
      () => setState("saved"),
      (e) => {
        setState(null);
        setErr(errText(e));
      },
    );
  }, []);
  const flush = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    run(() => latest.current());
  }, [run]);
  useEffect(() => flush, [flush]);

  const change = (next: Partial<Settings>) => {
    setEdits((x) => ({ ...x, ...next }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };
  const setModel = (k: keyof Models, v: string) => change({ models: { ...s.models, [k]: v } });

  const changeProfile = (next: Partial<Profile>) =>
    run(async () => {
      must(await supabase.from("profiles").update(next).eq("id", profile.id));
      await refreshProfile();
    });
  const changeBase = (base_language: string) => changeProfile({ base_language });
  const changeConsent = (yes: boolean) => changeProfile(consent(yes));

  return (
    <div className="space-y-6">
      <TopBar title={t("me.settings")} back="/me">
        <span role="status" className="flex items-center gap-1 text-sm font-bold text-muted">
          {state === "saving" && <LoaderCircle className="size-5 animate-spin" aria-label={t("busy.saving")} />}
          {state === "saved" && <><Check className="size-5 text-accent" strokeWidth={3.5} /> {t("saved")}</>}
        </span>
      </TopBar>
      <ErrorNote message={err} />

      <div>
        <span className="label">{t("ai.title")}</span>
        <AiStatus />
      </div>
      <Field label={t("setup.speak")}>
        <select className="input" value={profile.base_language ?? "en"} onChange={(e) => changeBase(e.target.value)}>
          {LANGUAGES.filter((l) => l.code !== langs.targetCode).map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
      </Field>
      <div role="group" aria-label={t("newPerDay")}>
        <span className="label">{t("newPerDay")}</span>
        <Stepper value={s.newCardsPerDay} min={0} max={100} onChange={(newCardsPerDay) => change({ newCardsPerDay })} />
        <span className="mt-1 block text-sm text-muted">{t("newPerDay.hint")}</span>
      </div>
      <div>
        <span className="label">{t("voices")}</span>
        <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2" role="group" aria-label={t("voices")}>
          {VOICES.map(({ choice, face, label }) => (
            <button key={choice} onClick={() => change({ voices: choice })} aria-pressed={s.voices === choice}
              className={`btn flex-col gap-0 px-2 py-2 text-sm ${s.voices === choice ? "border-accent bg-accent-soft" : ""}`}>
              <span aria-hidden className="text-3xl leading-tight">{face}</span> {t(label)}
            </button>
          ))}
        </div>
      </div>
      <Switch on={s.chimes} label={t("settings.chimes")} onChange={(chimes) => change({ chimes })} />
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

      <div>
        <span className="label">{t("data.yours")}</span>
        <Switch on={!!profile.consent_at} label={t("data.share")} onChange={changeConsent} />
        <Link href="/privacy" className="mt-2 block text-sm font-bold text-muted underline">{t("data.more")}</Link>
      </div>

      <details className="panel group">
        <summary className="flex cursor-pointer items-center justify-between font-extrabold">{t("advanced")} <ChevronDown className="size-5 text-muted transition group-open:rotate-180" /></summary>
        <div className="mt-4 space-y-5">
          <Field label={t("imageStyle")}>
            <textarea className="input min-h-24" value={s.imageStylePrompt} onChange={(e) => change({ imageStylePrompt: e.target.value })} />
          </Field>
          <div role="group" aria-label={t("productionAfter")}>
            <span className="label">{t("productionAfter")}</span>
            <Stepper value={s.productionUnlockDays} min={1} max={30} onChange={(productionUnlockDays) => change({ productionUnlockDays })} />
            <span className="mt-1 block text-sm text-muted">{t("productionAfter.hint")}</span>
          </div>
          <ModelFields models={s.models} onChange={setModel} />
          <button className="btn w-full" onClick={() => change({ models: resolveSettings({ ...profile, settings: null }).models })}>{t("models.reset")}</button>
        </div>
      </details>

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
  const voicesOf = (model: string) => lists.speech?.find((m) => m.id === model)?.voices ?? [];
  return (
    <>
      {MODEL_FIELDS.map(({ key, label, list, voice }) => (
        <div key={key} className="space-y-2">
        <Field label={t(label)}>
          <input className="input font-mono" list={list && `${list}-models`} value={models[key]} onChange={(e) => onChange(key, e.target.value)} autoComplete="off" autoCapitalize="off" />
          {list && <datalist id={`${list}-models`}>{(lists[list] ?? []).map((m) => <option key={m.id} value={m.id} />)}</datalist>}
        </Field>
        {voice && (voicesOf(models[key]).length ? (
          <select className="input" aria-label={t("models.voice")} value={models[voice]} onChange={(e) => onChange(voice, e.target.value)}>
            {!voicesOf(models[key]).includes(models[voice]) && <option value={models[voice]}>{models[voice] || "–"}</option>}
            {voicesOf(models[key]).map((v) => <option key={v}>{v}</option>)}
          </select>
        ) : (
          <input className="input font-mono" aria-label={t("models.voice")} value={models[voice]} onChange={(e) => onChange(voice, e.target.value)} />
        ))}
        </div>
      ))}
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
