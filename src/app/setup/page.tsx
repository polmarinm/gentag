"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import { getApiKey, setApiKey } from "@/lib/openrouter";
import { LANGUAGES } from "@/lib/languages";
import { supabase } from "@/lib/supabase";

export default function SetupPage() {
  const { profile, refreshProfile } = useApp();
  const router = useRouter();
  const [base, setBase] = useState(profile.base_language ?? "en");
  const [target, setTarget] = useState(profile.target_language ?? "");
  const [key, setKey] = useState(getApiKey() ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!target || target === base) return setErr("Pick a target language different from your base language.");
    if (key.trim() && !key.trim().startsWith("sk-")) return setErr("That doesn't look like an OpenRouter key (it starts with sk-or-…).");
    setBusy(true);
    setErr(null);
    try {
      setApiKey(key.trim() || null);
      const { error } = await supabase
        .from("profiles")
        .update({ base_language: base, target_language: target })
        .eq("id", profile.id);
      if (error) throw error;
      // Every account starts with an inbox collection for its own material.
      const { count } = await supabase.from("collections").select("id", { count: "exact", head: true });
      if (!count) await supabase.from("collections").insert({ title: "My texts", position: 0 });
      await refreshProfile();
      router.replace("/");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-md space-y-5">
      <div>
        <h1 className="h1">Set up Gentag</h1>
        <p className="text-sm text-muted">Pick two languages and you&apos;re ready.</p>
      </div>
      <div>
        <label className="label">I speak (explanations and card fronts)</label>
        <select className="input" value={base} onChange={(e) => setBase(e.target.value)}>
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
      </div>
      <div>
        <label className="label">I&apos;m learning</label>
        <select className="input" value={target} onChange={(e) => setTarget(e.target.value)} disabled={!!profile.target_language}>
          <option value="">Choose…</option>
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
        {profile.target_language && <p className="mt-1 text-xs text-muted">One target language per account.</p>}
      </div>
      <div>
        <label className="label">OpenRouter API key (optional)</label>
        <input className="input font-mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-or-v1-…" />
        <p className="mt-1 text-xs text-muted">
          Only for your own texts and for corrections; Gentag&apos;s stories don&apos;t need it. It stays in this browser and
          goes straight to OpenRouter, never to the Gentag server. Get one at openrouter.ai/keys.
        </p>
      </div>
      <ErrorNote message={err} />
      <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Saving…" : "Start learning"}</button>
    </form>
  );
}
