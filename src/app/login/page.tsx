"use client";

import { Check, KeyRound, Mail, Ticket, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import Cactus from "@/components/Cactus";
import InstallHint from "@/components/InstallHint";
import UiLanguages from "@/components/UiLanguages";
import { authText, turnAway, useTurnedAway } from "@/lib/auth";
import { MIN_AGE } from "@/lib/consent";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const t = useT();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const away = useTurnedAway();
  const [sent, setSent] = useState(false);
  const [invited, setInvited] = useState(false);
  const signup = mode === "signup";
  const forgot = mode === "forgot";
  useEffect(() => {
    const asked = new URLSearchParams(location.search);
    const code = asked.get("invite");
    if (code) {
      setInvite(code);
      setInvited(true);
      setMode("signup");
    } else if (asked.has("forgot")) setMode("forgot");
  }, []);
  const go = (to: typeof mode) => {
    setMode(to);
    setErr(null);
    turnAway(null);
    setSent(false);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    turnAway(null);
    setSent(false);
    try {
      if (forgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/password` });
        if (error) throw error;
        return setSent(true);
      }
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
        <Cactus className="size-36" mood={signup ? "happy" : forgot ? "sad" : "calm"} />
        <h1 className="text-4xl font-black">Gentag</h1>
        <p className="text-lg font-bold text-muted">{t(forgot ? "password.forgot" : "login.tagline")}</p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <Box icon={Mail} label={t("login.email")} type="email" autoComplete="email" required value={email} onChange={setEmail} />
        {!forgot && <Box icon={KeyRound} label={t("login.password")} type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : 6} value={password} onChange={setPassword} />}
        {signup && (invited ? (
          <p className="flex min-h-14 items-center gap-3 rounded-2xl bg-accent-soft px-4 font-extrabold text-accent"><Ticket className="size-6" /> {t("login.invited")} <Check className="ms-auto size-6" strokeWidth={3.5} /></p>
        ) : (
          <Box icon={Ticket} label={t("login.invite")} autoComplete="off" autoCapitalize="characters" value={invite} onChange={setInvite} />
        ))}
        {(err || away) && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{err ?? t(away!)}</p>}
        {sent && <p role="status" className="rounded-2xl bg-accent-soft px-4 py-3 text-sm font-bold text-accent">{t(forgot ? "password.sent" : "login.confirm")}</p>}
        {signup && <p className="text-center text-sm font-bold text-muted">{t("login.age", { age: MIN_AGE })} <Link href="/privacy" className="underline">{t("data.yours")}</Link></p>}
        <button className="btn btn-primary btn-big" disabled={busy}>{t(busy ? "loading" : signup ? "login.create" : forgot ? "password.send" : "login.enter")}</button>
      </form>
      <div className="grid grid-cols-1 gap-1">
        <button className="btn btn-ghost" onClick={() => go(mode === "signin" ? "signup" : "signin")}>
          {t(mode === "signin" ? "login.noAccount" : "login.haveOne")}
        </button>
        {mode === "signin" && <button className="btn btn-ghost text-sm text-muted" onClick={() => go("forgot")}>{t("password.forgot")}</button>}
      </div>
      {/* The invitation would be lost on the way to the home screen: that can wait until they are in. */}
      {!signup && <InstallHint />}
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
