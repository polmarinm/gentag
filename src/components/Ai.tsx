"use client";

import { AudioLines, CreditCard, Gift, KeyRound, Languages, MessageCircleQuestion, Sparkles, Unplug, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { startConnect } from "@/lib/connect";
import { useT, type Key } from "@/lib/i18n";
import { onNotice } from "@/lib/notice";
import { saveApiKey } from "@/lib/keySync";
import { getApiKey, hasGift, keyStatus, onApiKey, whenNoKey } from "@/lib/openrouter";
import { ErrorNote, errText, Sheet } from "./ui";

const GIVES: { icon: LucideIcon; label: Key; color: string }[] = [
  { icon: AudioLines, label: "ai.voice", color: "text-listen" },
  { icon: Languages, label: "ai.texts", color: "text-understand" },
  { icon: MessageCircleQuestion, label: "ai.help", color: "text-produce" },
  { icon: CreditCard, label: "ai.cost", color: "text-build" },
];

/** What the AI is for, what it costs, and one button. */
export function ConnectAi({ onKey }: { onKey?: () => void }) {
  const t = useT();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const looksRight = key.trim().startsWith("sk-");

  async function connect() {
    setBusy(true);
    setErr(null);
    try {
      await startConnect(pathname);
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-1 gap-2.5">
        {GIVES.map(({ icon: Icon, label, color }) => (
          <li key={label} className="flex items-center gap-3 text-start font-bold leading-snug"><Icon className={`size-7 shrink-0 ${color}`} /> {t(label)}</li>
        ))}
      </ul>
      <button className="btn btn-primary btn-big" onClick={connect} disabled={busy}><Sparkles className="size-6" /> {t("ai.connect")}</button>
      <ErrorNote message={err} />
      {!typing ? (
        <button className="btn btn-ghost w-full" onClick={() => setTyping(true)}><KeyRound className="size-5" /> {t("ai.haveKey")}</button>
      ) : (
        <form className="space-y-2" onSubmit={(e) => {
          e.preventDefault();
          if (!looksRight) return setErr(t("err.keyShape"));
          saveApiKey(key);
          onKey?.();
        }}>
          <input className="input font-mono" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-or-v1-…" aria-label={t("key.title")} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <button className="btn w-full" disabled={!key.trim()}>{t("save")}</button>
        </form>
      )}
    </div>
  );
}

/** Settings: connected or not, and how much it has spent. */
export function AiStatus() {
  const t = useT();
  const connected = useSyncExternalStore(onApiKey, () => !!getApiKey(), () => false);
  const given = useSyncExternalStore(onApiKey, hasGift, () => false);
  const [status, setStatus] = useState<{ spent: number; limit: number | null } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!connected) return;
    setErr(null);
    keyStatus().then(setStatus, (e) => setErr(errText(e)));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- another key, another account
  }, [connected, given]);
  useEffect(load, [load]);

  if (!connected) return <div className="panel"><ConnectAi /></div>;
  const money = (n: number) => `$${n.toFixed(2)}`;
  return (
    <div className="panel flex items-center gap-3 p-3">
      {given ? <Gift className="size-8 shrink-0 text-build" /> : <Sparkles className="size-8 shrink-0 text-accent" />}
      <div className="min-w-0 flex-1 leading-tight">
        <p className="font-extrabold">{t(given ? "ai.gift" : "ai.connected")}</p>
        {status && <p className="text-sm text-muted">{t(status.limit ? "ai.spentOf" : "ai.spent", { spent: money(status.spent), limit: money(status.limit ?? 0) })}</p>}
        {err && <p role="alert" className="text-sm font-bold text-danger">{err}</p>}
      </div>
      {!given && <button className="btn btn-ghost btn-icon" aria-label={t("ai.disconnect")} onClick={() => {
        if (!confirm(t("ai.disconnectAsk"))) return;
        saveApiKey(null);
        setStatus(null);
      }}><Unplug className="size-6" /></button>}
    </div>
  );
}

/** Opens by itself when something needs the AI and it is not connected. */
export function AiNeeded() {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => whenNoKey(() => setOpen(true)), []);
  if (!open) return null;
  return (
    <Sheet onClose={() => setOpen(false)}>
      <h2 className="h1 mb-2 text-center">{t("ai.needed")}</h2>
      <p className="mb-4 text-center text-muted">{t("ai.once")}</p>
      <ConnectAi onKey={() => setOpen(false)} />
    </Sheet>
  );
}

const NOTICE_MS = 4500;

/** A few words at the bottom that go away on their own. */
export function Notice() {
  const [message, setMessage] = useState<{ text: string } | null>(null);
  useEffect(() => onNotice((text) => setMessage({ text })), []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 flex justify-center px-4">
      <p role="alert" className="animate-pop rounded-2xl bg-foreground px-4 py-3 text-center text-sm font-extrabold text-background shadow-lg">{message.text}</p>
    </div>
  );
}
