"use client";

import { BellRing, Moon, Sun, Sunrise, X, type LucideIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useT, type Key } from "@/lib/i18n";
import { canRemind, reminderTime, remindAt, stopReminding, type Can } from "@/lib/reminders";
import { track } from "@/lib/track";
import InstallHint from "./InstallHint";
import { ErrorNote, Switch } from "./ui";

const MOMENTS: { at: string; icon: LucideIcon; label: Key; color: string }[] = [
  { at: "08:30", icon: Sunrise, label: "remind.morning", color: "text-build" },
  { at: "14:30", icon: Sun, label: "remind.midday", color: "text-recite" },
  { at: "20:30", icon: Moon, label: "remind.evening", color: "text-listen" },
];
const OFFERED = "gentag.reminder";

const useCan = (): Can => useSyncExternalStore(() => () => {}, canRemind, () => "no");

/** undefined = still finding out. */
function useReminder() {
  const t = useT();
  const [at, setAt] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    reminderTime().then((x) => alive && setAt(x), () => {});
    return () => {
      alive = false;
    };
  }, []);
  async function choose(next: string | null) {
    setBusy(true);
    setErr(null);
    const before = at;
    setAt(next);
    try {
      if (!next) await stopReminding();
      else if (!(await remindAt(next))) {
        setAt(before);
        setErr(t("remind.blocked"));
      }
      track("reminder_set", { at: next ? next.slice(0, 2) : "" });
    } catch {
      setAt(before);
      setErr(t("remind.failed"));
    } finally {
      setBusy(false);
    }
  }
  return { at, busy, err, choose };
}

function Moments({ at, busy, onChoose }: { at: string | null; busy: boolean; onChoose: (at: string) => void }) {
  const t = useT();
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("remind.when")}>
      {MOMENTS.map(({ at: x, icon: Icon, label, color }) => (
        <button key={x} type="button" disabled={busy} aria-pressed={at === x} onClick={() => onChoose(x)}
          className={`btn flex-col gap-0.5 px-1 py-2 text-sm ${at === x ? "border-accent bg-accent-soft" : ""}`}>
          <Icon className={`size-8 ${color}`} aria-hidden /> <span className="tabular-nums">{x}</span> <span className="sr-only">{t(label)}</span>
        </button>
      ))}
    </div>
  );
}

/** In Settings: on or off, and when. */
export default function Reminder() {
  const t = useT();
  const can = useCan();
  const { at, busy, err, choose } = useReminder();
  if (can === "no" || at === undefined) return null;
  if (can === "install") return <InstallHint always title="remind.install" />;
  return (
    <div className="space-y-2">
      <Switch on={!!at} icon={BellRing} label={t("remind.title")} onChange={(on) => void choose(on ? MOMENTS[2].at : null)} />
      {at && (
        <>
          <Moments at={at} busy={busy} onChoose={(x) => void choose(x)} />
          <input type="time" className="input text-center text-xl font-black tabular-nums" aria-label={t("remind.when")} value={at} onChange={(e) => e.target.value && void choose(e.target.value)} />
        </>
      )}
      <ErrorNote message={can === "blocked" && at ? t("remind.blocked") : err} />
    </div>
  );
}

/** After a session, once: the best moment to decide when the next one will be. */
export function ReminderOffer() {
  const t = useT();
  const can = useCan();
  const { at, busy, err, choose } = useReminder();
  const [hidden, setHidden] = useState(() => {
    try {
      return !!localStorage.getItem(OFFERED);
    } catch {
      return true;
    }
  });
  if (hidden || can !== "yes" || at === undefined) return null;
  const never = () => {
    try {
      localStorage.setItem(OFFERED, "1");
    } catch {}
    setHidden(true);
  };
  return (
    <section className="panel w-full space-y-3 p-3 text-start" aria-label={t("remind.offer")}>
      <div className="flex items-center gap-3">
        <BellRing className="size-8 shrink-0 text-recite" />
        <p className="flex-1 font-extrabold leading-tight">{t(at ? "remind.done" : "remind.offer")}</p>
        <button type="button" className="btn btn-ghost btn-icon" onClick={never} aria-label={t("close")}><X className="size-5" /></button>
      </div>
      <Moments at={at} busy={busy} onChoose={(x) => void choose(x)} />
      <ErrorNote message={err} />
    </section>
  );
}
