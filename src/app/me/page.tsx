"use client";

import { useQuery } from "@tanstack/react-query";
import { ChartColumn, ChevronRight, Dumbbell, Flame, LogOut, MessageCircleHeart, Settings2, Shield, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { signOut, useApp } from "@/components/AppShell";
import { LevelBar, Medals } from "@/components/game";
import InstallHint from "@/components/InstallHint";
import Ring from "@/components/Ring";
import { ErrorNote, errText, TopBar } from "@/components/ui";
import UiLanguages from "@/components/UiLanguages";
import { hasDrafts } from "@/lib/drafts";
import { useT, type Key, type UiLanguage } from "@/lib/i18n";
import { gameOf, minutesADay, minutesOf, totalsQuery } from "@/lib/game";
import { daysQuery } from "@/lib/practice";
import { localDay, weekSeconds } from "@/lib/progress";
import { GOALS, hoursText } from "@/lib/settings";

export default function MePage() {
  const t = useT();
  const { profile, saveProfile, settings, saveSettings } = useApp();
  const days = useQuery(daysQuery);
  const totals = useQuery(totalsQuery);
  const game = days.data && totals.data ? gameOf(days.data, totals.data, localDay(), profile) : null;
  const [failed, setErr] = useState<string | null>(null);
  const missing = game ? null : (days.error ?? totals.error);
  const load = () => {
    setErr(null);
    void days.refetch();
    void totals.refetch();
  };

  const save = (job: Promise<unknown>) => {
    setErr(null);
    job.catch((e) => setErr(errText(e)));
  };
  const setGoal = (weekly_goal_minutes: number) => save(saveProfile({ weekly_goal_minutes }));
  const keepLanguage = (uiLanguage: UiLanguage) => save(saveSettings({ ...settings, uiLanguage }));
  function leave() {
    if (hasDrafts() && !confirm(t("signOutAsk"))) return;
    void signOut();
  }

  const goal = profile.weekly_goal_minutes;
  const week = game ? minutesOf(weekSeconds(game.days, localDay())) : 0;
  const { current, shields } = game?.streak ?? { current: 0, shields: 0 };

  return (
    <div className="space-y-6">
      <TopBar title={t("nav.me")}>
        <UiLanguages onChange={keepLanguage} />
      </TopBar>
      <ErrorNote message={failed ?? (missing && errText(missing))} onRetry={load} />
      <InstallHint />

      <section className="flex flex-col items-center gap-4">
        <Ring value={week / goal} className="size-44">
          <span className="text-3xl font-black tabular-nums">{hoursText(week)}</span>
          <span className="max-w-24 text-center text-sm font-bold text-muted">{t("week.goal", { goal: hoursText(goal) })}</span>
        </Ring>
        <div className="grid w-full grid-cols-3 gap-2" role="group" aria-label={t("goal")}>
          {GOALS.map((g) => (
            <button key={g} onClick={() => setGoal(g)} aria-pressed={g === goal} className={`btn flex-col gap-0 px-1 py-2 ${g === goal ? "btn-primary" : ""}`}>
              <span className="text-xl font-black">{hoursText(g)}</span>
              <span className="text-xs opacity-75">{t("goal.day", { n: minutesADay(g) })}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <Fact icon={Flame} color="text-build" value={current} label={t("streak", { n: current })} />
        <Fact icon={Shield} color="text-listen" value={shields} label={t("shields", { n: shields })} />
        {game && <div className="col-span-2"><LevelBar game={game} /></div>}
      </section>

      {game && (
        <section className="space-y-4">
          <h2 className="h2">{t("medals")}</h2>
          <Medals medals={game.medals} />
        </section>
      )}

      <nav className="grid grid-cols-1 gap-2">
        <Row href="/practice" icon={Dumbbell} label="nav.practice" />
        <Row href="/stats" icon={ChartColumn} label="me.stats" />
        <Row href="/coach" icon={MessageCircleHeart} label="me.coach" />
        <Row href="/settings" icon={Settings2} label="me.settings" />
        <button className="btn btn-ghost mt-2" onClick={leave}><LogOut className="size-5" /> {t("signOut")}</button>
      </nav>
    </div>
  );
}

function Fact({ icon: Icon, color, value, label }: { icon: LucideIcon; color: string; value: number | string; label: string }) {
  return (
    <div className="panel flex items-center gap-3 p-3">
      <Icon className={`size-9 shrink-0 ${color}`} />
      <div className="min-w-0 leading-tight">
        <p className="text-2xl font-black tabular-nums">{value}</p>
        <p className="text-xs font-bold text-muted">{label}</p>
      </div>
    </div>
  );
}

function Row({ href, icon: Icon, label }: { href: string; icon: LucideIcon; label: Key }) {
  const t = useT();
  return (
    <Link href={href} className="btn btn-big justify-start text-base">
      <Icon className="size-6 text-accent" /> <span className="flex-1 text-start">{t(label)}</span> <ChevronRight className="size-5 text-muted" />
    </Link>
  );
}
