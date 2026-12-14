"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import { coachTurn, parseProposalValue } from "@/lib/ai";
import { computeMetrics, summarizeMetrics } from "@/lib/metrics";
import { applySettingChange } from "@/lib/settings";
import { supabase, must } from "@/lib/supabase";
import type { CoachMessage, Proposal } from "@/lib/types";

export default function CoachPage() {
  const { settings, langs, saveSettings, profile, refreshProfile } = useApp();
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  async function load() {
    setMessages(must(await supabase.from("coach_messages").select("*").order("created_at").limit(200)) as CoachMessage[]);
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function ask(mode: "checkin" | "chat", userText?: string) {
    setBusy(true);
    setErr(null);
    try {
      if (userText) {
        const saved = must(
          await supabase.from("coach_messages").insert({ role: "user", content: userText }).select().single(),
        ) as CoachMessage;
        setMessages((m) => [...m, saved]);
      }
      const metrics = summarizeMetrics(await computeMetrics());
      const history = [...messages, ...(userText ? [{ role: "user" as const, content: userText }] : [])].map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const reply = await coachTurn(settings.models.chat, langs, settings, metrics, history, mode);
      const proposals: Proposal[] = reply.proposals.map((p) => ({
        key: p.key,
        value: parseProposalValue(p.key, p.value),
        reason: p.reason,
        status: "pending",
      }));
      const saved = must(
        await supabase
          .from("coach_messages")
          .insert({ role: "assistant", content: reply.message, kind: mode, proposals: proposals.length ? proposals : null })
          .select()
          .single(),
      ) as CoachMessage;
      setMessages((m) => [...m, saved]);
      if (mode === "checkin") {
        await supabase.from("profiles").update({ last_coach_checkin_at: new Date().toISOString() }).eq("id", profile.id);
        await refreshProfile();
      }
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function decide(msg: CoachMessage, index: number, accept: boolean) {
    setErr(null);
    try {
      const p = msg.proposals![index];
      if (accept) await saveSettings(applySettingChange(settings, p.key, p.value));
      const proposals = msg.proposals!.map((x, i) => (i === index ? { ...x, status: accept ? "accepted" : "rejected" } : x));
      await supabase.from("coach_messages").update({ proposals }).eq("id", msg.id);
      setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, proposals: proposals as Proposal[] } : x)));
    } catch (e) {
      setErr(errText(e));
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">Coach</h1>
          <p className="text-sm text-muted">
            Looks at your real numbers, asks what isn&apos;t working, and proposes changes. Nothing changes unless you accept.
          </p>
        </div>
        <button className="btn" onClick={() => ask("checkin")} disabled={busy}>Run a check-in</button>
      </div>

      <div className="space-y-3">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] space-y-3 rounded-2xl px-4 py-3 text-sm leading-6 ${m.role === "user" ? "bg-accent text-white dark:text-black" : "panel"}`}>
              {m.kind === "checkin" && m.role === "assistant" && <span className="chip">check-in</span>}
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.proposals?.map((p, i) => (
                <div key={i} className="rounded-lg border border-border p-3">
                  <p className="font-medium">
                    {p.key} → <code>{String(p.value)}</code>
                    <span className="ml-2 text-xs text-muted">(now: {String((settings as Record<string, unknown>)[p.key])})</span>
                  </p>
                  <p className="text-muted">{p.reason}</p>
                  {p.status === "pending" ? (
                    <div className="mt-2 flex gap-2">
                      <button className="btn btn-primary" onClick={() => decide(m, i, true)}>Accept</button>
                      <button className="btn" onClick={() => decide(m, i, false)}>Reject</button>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-muted">{p.status}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {messages.length === 0 && (
          <p className="text-sm text-muted">No conversation yet. Run a check-in, or ask anything about how you&apos;re learning.</p>
        )}
        {busy && <p className="text-sm text-muted">Coach is thinking…</p>}
        <div ref={bottom} />
      </div>
      <ErrorNote message={err} />

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || busy) return;
          const t = input.trim();
          setInput("");
          void ask("chat", t);
        }}
      >
        <input className="input" placeholder="e.g. “Mnemonics take me too long” or “I want images in a pixel-art style”" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn btn-primary shrink-0" disabled={busy}>Send</button>
      </form>
    </div>
  );
}
