"use client";

import { KeyRound, Mail, Ticket, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import Cactus from "@/components/Cactus";
import InstallHint from "@/components/InstallHint";
import UiLanguages from "@/components/UiLanguages";
import { errText } from "@/components/ui";
import { MIN_AGE } from "@/lib/consent";
import { tr, useT, type Key } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** The ones people run into, in their language. The rest, as they come. */
function authText(e: unknown): string {
  const code = (e as { code?: string })?.code;
  const known: Record<string, Key> = {
    invalid_credentials: "login.wrong",
    user_already_exists: "login.exists",
    email_not_confirmed: "login.confirm",
    weak_password: "login.weak",
    over_request_rate_limit: "login.slow",
  };
  if (code && known[code]) return tr(known[code]);
  // The database refuses sign-ups without a valid code.
  if (/database error/i.test((e as Error)?.message ?? "")) return tr("login.badInvite");
  return errText(e);
}

export default function LoginPage() {
  const t = useT();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setSent(false);
    try {
      const { data, error } = signup
        ? await supabase.auth.signUp({ email, password, options: { data: { invite_code: invite.trim() } } })
        : await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.session) setSent(true);
    } catch (e) {
      setErr(authText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))]">
      <div className="flex justify-end"><UiLanguages /></div>
      <div className="flex flex-col items-center gap-2 text-center">
        <Cactus className="size-36" mood={signup ? "happy" : "calm"} />
        <h1 className="text-4xl font-black">Gentag</h1>
        <p className="text-lg font-bold text-muted">{t("login.tagline")}</p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <Box icon={Mail} label={t("login.email")} type="email" autoComplete="email" required value={email} onChange={setEmail} />
        <Box icon={KeyRound} label={t("login.password")} type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={6} value={password} onChange={setPassword} />
        {signup && <Box icon={Ticket} label={t("login.invite")} autoComplete="off" value={invite} onChange={setInvite} />}
        {err && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{err}</p>}
        {sent && <p role="status" className="rounded-2xl bg-accent-soft px-4 py-3 text-sm font-bold text-accent">{t("login.confirm")}</p>}
        {signup && <p className="text-center text-sm font-bold text-muted">{t("login.age", { age: MIN_AGE })} <Link href="/privacy" className="underline">{t("data.yours")}</Link></p>}
        <button className="btn btn-primary btn-big" disabled={busy}>{t(busy ? "loading" : signup ? "login.create" : "login.enter")}</button>
      </form>
      <button className="btn btn-ghost" onClick={() => { setMode(signup ? "signin" : "signup"); setErr(null); }}>
        {t(signup ? "login.haveOne" : "login.noAccount")}
      </button>
      <InstallHint />
    </main>
  );
}

function Box({ icon: Icon, label, onChange, ...input }: { icon: LucideIcon; label: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  return (
    <label className="relative block">
      <Icon className="absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
      <input {...input} className="input min-h-14 ps-12" placeholder={label} aria-label={label} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
