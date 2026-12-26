"use client";

import { useEffect, useState } from "react";
import { signOut, useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import { hasDrafts } from "@/lib/drafts";
import { LANGUAGES, language } from "@/lib/languages";
import { getApiKey, listModels, setApiKey } from "@/lib/openrouter";
import { resolveSettings, type Settings } from "@/lib/settings";
import { supabase, must } from "@/lib/supabase";

type Invite = { code: string; uses_left: number; created_at: string };

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export default function SettingsPage() {
  const { settings, saveSettings, profile, refreshProfile } = useApp();
  const [s, setS] = useState<Settings>(settings);
  const [key, setKey] = useState(getApiKey() ?? "");
  const [base, setBase] = useState(profile.base_language ?? "en");
  const [speech, setSpeech] = useState<{ id: string; voices: string[] }[]>([]);
  const [stt, setStt] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    listModels("speech").then(setSpeech);
    listModels("transcription").then((l) => setStt(l.map((m) => m.id)));
    listModels("image").then((l) => setImages(l.map((m) => m.id)));
  }, []);

  async function loadInvites() {
    if (profile.is_owner) setInvites(must(await supabase.from("invite_codes").select("*").order("created_at", { ascending: false })) as Invite[]);
  }
  useEffect(() => {
    void loadInvites();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.is_owner]);

  async function save() {
    setErr(null);
    setMsg(null);
    try {
      setApiKey(key || null);
      await saveSettings(s);
      if (base !== profile.base_language) {
        must(await supabase.from("profiles").update({ base_language: base }).eq("id", profile.id));
        await refreshProfile();
      }
      setMsg("Saved.");
    } catch (e) {
      setErr(errText(e));
    }
  }

  function leave() {
    if (hasDrafts() && !confirm("You have unfinished writing on this device and it will be deleted. Sign out anyway?")) return;
    void signOut();
  }

  async function newInvite() {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
    const uses = Number(prompt("How many people can use this code?", "1") ?? "0");
    if (!uses) return;
    must(await supabase.from("invite_codes").insert({ code, uses_left: uses }));
    await loadInvites();
  }

  const voices = speech.find((m) => m.id === s.models.tts)?.voices ?? [];
  const setModel = (k: keyof Settings["models"], v: string) => setS({ ...s, models: { ...s.models, [k]: v } });

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <h1 className="h1">Settings</h1>

      <section className="space-y-4">
        <h2 className="h2">Account</h2>
        <Field label="OpenRouter API key" hint="Kept only in this browser. On a new device you'll enter it again.">
          <input className="input font-mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-or-v1-…" />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Your language">
            <select className="input" value={base} onChange={(e) => setBase(e.target.value)}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
            </select>
          </Field>
          <Field label="Learning" hint="One target language per account.">
            <input className="input" value={language(profile.target_language).native} disabled />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="h2">Learning</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="New cards per day">
            <input className="input" type="number" min={0} max={100} value={s.newCardsPerDay} onChange={(e) => setS({ ...s, newCardsPerDay: Number(e.target.value) })} />
          </Field>
          <Field label="Production card unlock (days of stability)" hint="When a recognition card gets this stable, its “say it” card appears.">
            <input className="input" type="number" min={1} max={30} value={s.productionUnlockDays} onChange={(e) => setS({ ...s, productionUnlockDays: Number(e.target.value) })} />
          </Field>
        </div>
        <Field label="Mnemonics">
          <select className="input" value={s.mnemonicMode} onChange={(e) => setS({ ...s, mnemonicMode: e.target.value as Settings["mnemonicMode"] })}>
            <option value="full">On every card</option>
            <option value="leeches">Only for cards I keep failing</option>
            <option value="off">Off</option>
          </select>
        </Field>
        <Field label="Image style" hint="Added to every image prompt (meaning and mnemonic images).">
          <textarea className="input min-h-20" value={s.imageStylePrompt} onChange={(e) => setS({ ...s, imageStylePrompt: e.target.value })} />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Coach check-in every … sessions">
            <input className="input" type="number" min={3} value={s.coachEverySessions} onChange={(e) => setS({ ...s, coachEverySessions: Number(e.target.value) })} />
          </Field>
          <Field label="… or every … reviews">
            <input className="input" type="number" min={50} value={s.coachEveryReviews} onChange={(e) => setS({ ...s, coachEveryReviews: Number(e.target.value) })} />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="h2">Models (OpenRouter)</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Chat (chunks, corrections, coach)">
            <input className="input font-mono text-xs" value={s.models.chat} onChange={(e) => setModel("chat", e.target.value)} />
          </Field>
          <Field label="Vision (photo transcription)">
            <input className="input font-mono text-xs" value={s.models.vision} onChange={(e) => setModel("vision", e.target.value)} />
          </Field>
          <Field label="Images">
            <input className="input font-mono text-xs" list="image-models" value={s.models.image} onChange={(e) => setModel("image", e.target.value)} />
            <datalist id="image-models">{images.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label="Transcription">
            <input className="input font-mono text-xs" list="stt-models" value={s.models.stt} onChange={(e) => setModel("stt", e.target.value)} />
            <datalist id="stt-models">{stt.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label="Speech">
            <input className="input font-mono text-xs" list="tts-models" value={s.models.tts} onChange={(e) => setModel("tts", e.target.value)} />
            <datalist id="tts-models">{speech.map((m) => <option key={m.id} value={m.id} />)}</datalist>
          </Field>
          <Field label="Voice">
            {voices.length ? (
              <select className="input" value={s.models.ttsVoice} onChange={(e) => setModel("ttsVoice", e.target.value)}>
                {!voices.includes(s.models.ttsVoice) && <option value={s.models.ttsVoice}>{s.models.ttsVoice || "(none)"}</option>}
                {voices.map((v) => <option key={v}>{v}</option>)}
              </select>
            ) : (
              <input className="input" value={s.models.ttsVoice} onChange={(e) => setModel("ttsVoice", e.target.value)} />
            )}
          </Field>
        </div>
        <button className="text-xs text-muted hover:text-foreground" onClick={() => setS({ ...s, models: resolveSettings(null, profile.target_language ?? "").models })}>
          Reset models to defaults
        </button>
      </section>

      <div className="flex items-center gap-3">
        <button className="btn btn-primary" onClick={save}>Save settings</button>
        {msg && <span className="text-sm text-accent">{msg}</span>}
      </div>
      <ErrorNote message={err} />

      {profile.is_owner && (
        <section className="space-y-3">
          <h2 className="h2">Invite codes</h2>
          <p className="text-sm text-muted">You own this instance. Friends need a code to sign up.</p>
          <button className="btn" onClick={newInvite}>New invite code</button>
          <ul className="space-y-1 text-sm">
            {invites.map((i) => (
              <li key={i.code} className="flex items-center gap-3">
                <code className="rounded bg-foreground/5 px-2 py-0.5">{i.code}</code>
                <span className="text-muted">{i.uses_left} uses left</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <button className="btn" onClick={leave}>Sign out</button>
      </section>
    </div>
  );
}
