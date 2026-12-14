"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { invite_code: invite.trim() } },
        });
        if (error) {
          // The DB trigger rejects sign-ups without a valid code.
          throw new Error(
            /database error/i.test(error.message)
              ? "That invite code isn't valid (or has no uses left). Ask the owner of this Gentag instance for one."
              : error.message,
          );
        }
        if (!data.session) setMsg("Check your email to confirm your account, then sign in.");
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-4">
        <div>
          <h1 className="h1">Gentag</h1>
          <p className="text-sm text-muted">Repeat real language until it&apos;s yours.</p>
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {mode === "signup" && (
          <div>
            <label className="label" htmlFor="invite">Invite code</label>
            <input id="invite" className="input" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="Not needed for the first account" />
            <p className="mt-1 text-xs text-muted">The first account on a new instance becomes its owner and needs no code.</p>
          </div>
        )}
        {msg && <p className="text-sm text-danger">{msg}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? "…" : mode === "signin" ? "Sign in" : "Create account"}
        </button>
        <button
          type="button"
          className="w-full text-center text-sm text-muted hover:text-foreground"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? "No account? Sign up" : "Have an account? Sign in"}
        </button>
      </form>
    </div>
  );
}
