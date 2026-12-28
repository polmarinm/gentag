"use client";

import { ArrowLeft, Briefcase, Clapperboard, Clock, Heart, House, Plane, Sparkles, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppShell";
import Cactus from "@/components/Cactus";
import Ring from "@/components/Ring";
import DataNotice from "@/components/setup/DataNotice";
import { Choice, Question } from "@/components/setup/parts";
import PlacementTest from "@/components/setup/PlacementTest";
import { ErrorNote, errText } from "@/components/ui";
import UiLanguages from "@/components/UiLanguages";
import { Arrow } from "@/components/learn/parts";
import { consent } from "@/lib/consent";
import { useDraft } from "@/lib/drafts";
import { useT, useUiLanguage, type Key } from "@/lib/i18n";
import { browserLanguage, language, LANGUAGES, langsOf } from "@/lib/languages";
import { minutesADay } from "@/lib/game";
import { GOALS, hoursText } from "@/lib/settings";
import { supabase, must } from "@/lib/supabase";
import { setTracking, track } from "@/lib/track";
import type { Reason } from "@/lib/types";

const REASONS: { reason: Reason; icon: LucideIcon; color: string; label: Key }[] = [
  { reason: "live", icon: House, color: "text-accent", label: "reason.live" },
  { reason: "people", icon: Heart, color: "text-produce", label: "reason.people" },
  { reason: "travel", icon: Plane, color: "text-listen", label: "reason.travel" },
  { reason: "work", icon: Briefcase, color: "text-build", label: "reason.work" },
  { reason: "culture", icon: Clapperboard, color: "text-understand", label: "reason.culture" },
  { reason: "fun", icon: Sparkles, color: "text-recite", label: "reason.fun" },
];

/** `level`: what we take for granted where there is no test. `from`: where the test begins. */
const KNOWN: { bars: number; label: Key; level: number; from: number }[] = [
  { bars: 0, label: "known.0", level: 0, from: 0 },
  { bars: 1, label: "known.1", level: 1, from: 1 },
  { bars: 2, label: "known.2", level: 2, from: 2 },
  { bars: 4, label: "known.3", level: 4, from: 3 },
];

type Answers = { base?: string; target?: string; reason?: Reason; known?: number; level?: number; start?: number; goal?: number };
type Screen = "base" | "target" | "reason" | "known" | "test" | "goal" | "data";

/** One question per screen. What you have answered stays on the device until the end. */
export default function SetupPage() {
  const t = useT();
  const ui = useUiLanguage();
  const router = useRouter();
  const { profile, refreshProfile } = useApp();
  const [stored, setStored, forget] = useDraft("setup", "{}");
  const a = useMemo(() => JSON.parse(stored) as Answers, [stored]);
  const [at, setAt] = useState<Screen | null>(null);
  const [paths, setPaths] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Someone who was already here and only has the new data notice to answer.
  const returning = !!profile.base_language && !!profile.target_language;
  useEffect(() => {
    if (returning) return;
    supabase.rpc("path_languages").then(({ data }) => setPaths(Object.fromEntries(((data ?? []) as { language: string; texts: number }[]).map((r) => [r.language, r.texts]))));
  }, [returning]);

  const tested = (x: Answers) => !!x.known && !!paths?.[x.target ?? ""];
  const screens = (x: Answers): Screen[] => (returning ? ["data"] : ["base", "target", "reason", "known", ...(tested(x) ? (["test"] as const) : []), "goal", "data"]);
  const order = screens(a);
  const screen = at && order.includes(at) ? at : order[0];
  const i = order.indexOf(screen);
  const base = a.base ?? (ui === "es" ? "es" : browserLanguage());

  function answer(next: Answers) {
    const all = { ...a, base, ...next };
    setStored(JSON.stringify(all));
    const list = screens(all);
    setAt(list[list.indexOf(screen) + 1] ?? screen);
    window.scrollTo(0, 0);
  }

  async function finish(yes: boolean) {
    setBusy(true);
    setErr(null);
    try {
      const mine = returning
        ? {}
        : {
            base_language: base,
            target_language: a.target,
            reason: a.reason,
            level: a.level ?? 0,
            path_start: a.start ?? 0,
            weekly_goal_minutes: a.goal ?? 90,
            settings: ui === "es" ? { ...profile.settings, uiLanguage: "es" as const } : profile.settings,
          };
      must(await supabase.from("profiles").update({ ...mine, ...consent(yes) }).eq("id", profile.id));
      await refreshProfile();
      setTracking(yes);
      if (!returning) track("setup_done", { target: a.target ?? "", base, reason: a.reason ?? "", known: a.known ?? 0, level: a.level ?? 0, start: a.start ?? 0, goal: a.goal ?? 90 });
      forget("{}");
      // Straight to the first lesson: everything else can wait.
      router.replace(!returning && paths?.[a.target ?? ""] ? "/learn" : "/");
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  const ready = LANGUAGES.filter((l) => paths?.[l.code]);
  const rest = LANGUAGES.filter((l) => !paths?.[l.code]);
  return (
    <div className="flex min-h-dvh flex-col gap-5 pt-[env(safe-area-inset-top)]">
      <header className="flex h-14 items-center gap-3">
        <div role="progressbar" aria-valuenow={Math.round((i / order.length) * 100)} aria-valuemin={0} aria-valuemax={100} className="h-4 flex-1 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(5, (i / order.length) * 100)}%` }} />
        </div>
        {screen === "base" ? <UiLanguages /> : <Cactus className="size-11" />}
      </header>

      {screen === "base" && (
        <Question title={t("setup.speak")}>
          <Cactus className="mx-auto size-28" mood="happy" />
          <div className="grid grid-cols-1 gap-2">
            {[language(base), ...LANGUAGES.filter((l) => l.code !== base)].map((l) => <Choice key={l.code} flag={l.flag} lang={l.code} label={l.native} on={l.code === base} onClick={() => answer({ base: l.code })} />)}
          </div>
        </Question>
      )}
      {screen === "target" && (
        <Question title={t("setup.learn")}>
          <div className="grid grid-cols-1 gap-2">
            {[...ready, ...rest].filter((l) => l.code !== base).map((l) => (
              <Choice key={l.code} flag={l.flag} lang={l.code} label={l.native} on={l.code === a.target} onClick={() => answer(l.code === a.target ? {} : { target: l.code, known: undefined, level: undefined, start: undefined })}
                hint={paths?.[l.code] ? <span className="text-accent">{t("setup.ready", { n: paths[l.code] })}</span> : undefined} />
            ))}
          </div>
        </Question>
      )}
      {screen === "reason" && (
        <Question title={t("setup.reason")}>
          <div className="grid grid-cols-1 gap-2">
            {REASONS.map((r) => <Choice key={r.reason} icon={r.icon} color={r.color} label={t(r.label)} on={a.reason === r.reason} onClick={() => answer({ reason: r.reason })} />)}
          </div>
        </Question>
      )}
      {screen === "known" && (
        <Question title={t("setup.known", { language: language(a.target).native })}>
          <div className="grid grid-cols-1 gap-2">
            {KNOWN.map((k, n) => <Choice key={k.label} bars={k.bars} label={t(k.label)} on={a.known === n} onClick={() => answer({ known: n, level: k.level, start: 0 })} />)}
          </div>
        </Question>
      )}
      {screen === "test" && <PlacementTest from={KNOWN[a.known ?? 1].from} langs={langsOf(base, a.target ?? "")} onDone={(level, start) => answer({ level, start })} />}
      {screen === "goal" && (
        <Question title={t("setup.goal")}>
          <div className="grid grid-cols-1 gap-3">
            {GOALS.map((g) => (
              <button key={g} onClick={() => answer({ goal: g })} aria-pressed={a.goal === g} className={`btn w-full justify-start gap-4 py-3 text-start ${a.goal === g ? "border-accent bg-accent-soft" : ""}`}>
                <Ring value={g / GOALS[GOALS.length - 1]} className="size-20"><Clock className="size-8 text-accent" strokeWidth={2.6} /></Ring>
                <span className="leading-tight"><span className="block text-2xl font-black">{t("goal.week", { time: hoursText(g) })}</span><span className="text-base font-bold text-muted">{t("goal.day", { n: minutesADay(g) })}</span></span>
              </button>
            ))}
          </div>
        </Question>
      )}
      {screen === "data" && <DataNotice busy={busy} onAnswer={finish} />}
      <ErrorNote message={err} />
      {i > 0 && (
        <div className="pointer-events-none sticky bottom-0 -mx-4 mt-auto grid grid-cols-2 bg-gradient-to-t from-background from-80% to-transparent px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-5 *:pointer-events-auto">
          <Arrow icon={ArrowLeft} label="previous" onClick={busy ? null : () => setAt(order[i - 1])} />
        </div>
      )}
    </div>
  );
}
