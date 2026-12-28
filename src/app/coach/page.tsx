"use client";

import { ArrowRight, Check, SendHorizontal, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import Cactus from "@/components/Cactus";
import { ErrorNote, errText, Loading, TopBar } from "@/components/ui";
import { coachTurn, parseProposalValue } from "@/lib/ai";
import { useDraft } from "@/lib/drafts";
import { useT, type Key } from "@/lib/i18n";
import { computeMetrics, summarizeMetrics } from "@/lib/metrics";
import { applySettingChange } from "@/lib/settings";
import { supabase, must } from "@/lib/supabase";
import type { CoachMessage, Proposal } from "@/lib/types";

/** What the coach may change, in words anyone understands. */
const LABELS: Record<string, Key> = {
  newCardsPerDay: "newPerDay",
  mnemonicMode: "mnemonics",
  imageStylePrompt: "imageStyle",
  productionUnlockDays: "productionAfter",
  coachEverySessions: "coach.everySessions",
  coachEveryReviews: "coach.everyReviews",
};
const MODES: Record<string, Key> = { full: "mnemonics.full", leeches: "mnemonics.leeches", off: "mnemonics.off" };

export default function CoachPage() {
  const t = useT();
  const { settings, langs, saveSettings, profile, refreshProfile } = useApp();
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [input, setInput, clearInput] = useDraft("coach");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** What to do again after a failure. */
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const opened = useRef(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const newest = must(
        await supabase.from("coach_messages").select("*").order("created_at", { ascending: false }).limit(200),
      ) as CoachMessage[];
      setMessages(newest.reverse());
    } catch (e) {
      setErr(errText(e));
      setRetry(() => load);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!messages.length) return;
    // Opens at the latest message, then follows the conversation.
    bottom.current?.scrollIntoView({ behavior: opened.current ? "smooth" : "instant", block: "end" });
    opened.current = true;
  }, [messages.length]);

  async function say(content: string) {
    setBusy(true);
    setErr(null);
    // Said at once. If it can't be saved, it goes back to the box.
    const shown = { id: crypto.randomUUID(), role: "user", content, kind: "chat", proposals: null, created_at: new Date().toISOString() } satisfies CoachMessage;
    const history = [...messages, shown];
    setMessages(history);
    clearInput();
    try {
      must(await supabase.from("coach_messages").insert({ id: shown.id, role: "user", content }));
      await reply("chat", history);
    } catch (e) {
      setMessages(messages);
      setInput(content);
      setErr(errText(e));
      setRetry(null); // still in the box: send it again
    } finally {
      setBusy(false);
    }
  }

  /** Asks the coach to answer. If it fails, what you said is already saved. */
  async function reply(mode: "checkin" | "chat", history: CoachMessage[]) {
    setBusy(true);
    setErr(null);
    try {
      const metrics = summarizeMetrics(await computeMetrics());
      const turns = history.map((m) => ({ role: m.role, content: m.content }));
      const answer = await coachTurn(settings.models.chat, langs, settings, { reason: profile.reason, weeklyMinutes: profile.weekly_goal_minutes }, metrics, turns, mode);
      const proposals: Proposal[] = answer.proposals.map((p) => ({
        key: p.key,
        value: parseProposalValue(p.key, p.value),
        reason: p.reason,
        status: "pending",
      }));
      const saved = must(
        await supabase
          .from("coach_messages")
          .insert({ role: "assistant", content: answer.message, kind: mode, proposals: proposals.length ? proposals : null })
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
      setRetry(() => () => void reply(mode, history));
    } finally {
      setBusy(false);
    }
  }

  async function decide(msg: CoachMessage, index: number, accept: boolean) {
    setErr(null);
    const p = msg.proposals![index];
    const proposals: Proposal[] = msg.proposals!.map((x, i) => (i === index ? { ...x, status: accept ? "accepted" : "rejected" } : x));
    const show = (list: Proposal[] | null) => setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, proposals: list } : x)));
    show(proposals);
    try {
      if (accept) await saveSettings(applySettingChange(settings, p.key, p.value));
      must(await supabase.from("coach_messages").update({ proposals }).eq("id", msg.id));
    } catch (e) {
      show(msg.proposals);
      setErr(errText(e));
      setRetry(null);
    }
  }

  const shown = (v: unknown) => (MODES[String(v)] ? t(MODES[String(v)]) : String(v));

  return (
    <div className="flex min-h-[calc(100dvh-12rem)] flex-col gap-4">
      <TopBar title={t("me.coach")} back="/me" />

      <div className="flex-1 space-y-3">
        {messages.length === 0 && !busy && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Cactus className="size-32" />
            <p className="font-bold text-muted">{t("coach.what")}</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] space-y-3 rounded-3xl px-4 py-3 leading-6 ${m.role === "user" ? "rounded-ee-lg bg-accent font-bold text-on-accent" : "rounded-es-lg border-2 border-border bg-surface"}`}>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.proposals?.map((p, i) => (
                <div key={i} className="space-y-2 rounded-2xl bg-accent-soft p-3">
                  <p className="font-extrabold">{LABELS[p.key] ? t(LABELS[p.key]) : p.key}</p>
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    <span className="text-muted line-through">{shown((settings as Record<string, unknown>)[p.key])}</span>
                    <ArrowRight className="size-4 text-accent" strokeWidth={3} />
                    <span className="text-accent">{shown(p.value)}</span>
                  </p>
                  <p className="text-sm">{p.reason}</p>
                  {p.status === "pending" ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button className="btn" onClick={() => decide(m, i, false)}><X className="size-5" strokeWidth={3} /> {t("coach.no")}</button>
                      <button className="btn btn-primary" onClick={() => decide(m, i, true)}><Check className="size-5" strokeWidth={3} /> {t("coach.yes")}</button>
                    </div>
                  ) : p.status === "accepted" ? (
                    <Check className="size-6 text-accent" strokeWidth={4} aria-label={t("done")} />
                  ) : (
                    <X className="size-6 text-muted" strokeWidth={4} aria-label={t("coach.no")} />
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {busy && <Loading label={t("thinking")} />}
      </div>
      <ErrorNote message={err} onRetry={retry ?? undefined} />

      <button className="btn w-full" onClick={() => reply("checkin", messages)} disabled={busy}><Sparkles className="size-5 text-recite" /> {t("coach.checkin")}</button>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim() && !busy) void say(input.trim());
        }}
      >
        <input className="input" placeholder={t("coach.write")} aria-label={t("coach.write")} value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn btn-primary btn-icon" disabled={busy || !input.trim()} aria-label={t("send")}><SendHorizontal className="size-5" /></button>
      </form>
      <div ref={bottom} />
    </div>
  );
}
