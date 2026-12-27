"use client";

import { ArrowLeft, Check, KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Cactus from "@/components/Cactus";
import { authText } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** To choose a new one: from Settings, or from the link of "I forgot it", which signs you in. */
export default function PasswordPage() {
  const t = useT();
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"busy" | "done" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    // It waits for the link to be read before answering.
    void supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    setErr(null);
    const { error } = await supabase.auth.updateUser({ password });
    setState(error ? null : "done");
    if (error) return setErr(authText(error));
    setTimeout(() => router.replace("/"), 1200);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col gap-6 px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))]">
      <button className="btn btn-ghost btn-icon -ms-2 self-start" aria-label={t("back")} onClick={() => (history.length > 1 && signedIn ? router.back() : router.replace("/login"))}><ArrowLeft className="size-6" /></button>
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <Cactus className="size-32" mood={state === "done" ? "happy" : "calm"} />
        <h1 className="h1">{t(signedIn === false ? "password.expired" : state === "done" ? "password.done" : "password.new")}</h1>
      </div>
      {signedIn === false && <button className="btn btn-primary btn-big" onClick={() => router.replace("/login?forgot=1")}>{t("password.another")}</button>}
      {signedIn && (
        <form onSubmit={save} className="space-y-3">
          <label className="relative block">
            <KeyRound className="absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
            <input className="input min-h-14 ps-12" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("password.new")} aria-label={t("password.new")} />
          </label>
          {err && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{err}</p>}
          <button className="btn btn-primary btn-big" disabled={!!state}>{state === "done" ? <Check className="size-7" strokeWidth={3.5} /> : t(state ? "loading" : "save")}</button>
        </form>
      )}
    </main>
  );
}
