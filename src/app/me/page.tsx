"use client";

import { BookHeart, ChartColumn, ChevronRight, Flame, Layers, LogOut, MessageCircleHeart, Settings2, Shield, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { signOut, useApp } from "@/components/AppShell";
import Ring from "@/components/Ring";
import { ErrorNote, errText, TopBar } from "@/components/ui";
import UiLanguages from "@/components/UiLanguages";
import { hasDrafts } from "@/lib/drafts";
import { useT, type Key, type UiLanguage } from "@/lib/i18n";
import { computeMetrics, type Metrics } from "@/lib/metrics";
import { loadPracticeDays } from "@/lib/practice";
import { computeStreak, localDay, weekSeconds, type PracticeDay } from "@/lib/progress";
import { supabase, must } from "@/lib/supabase";

const GOALS = [45, 90, 150];

export default function MePage() {
  const t = useT();
  const { profile, refreshProfile, settings, saveSettings } = useApp();
  const [days, setDays] = useState<PracticeDay[]>([]);
  const [m, setM] = useState<Metrics | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [practised, metrics] = await Promise.all([loadPracticeDays(), computeMetrics()]);
      setDays(practised);
      setM(metrics);
    } catch (e) {
      setErr(errText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(what: () => Promise<unknown>) {
    setErr(null);
    try {
      await what();
    } catch (e) {
      setErr(errText(e));
    }
  }
  const setGoal = (minutes: number) =>
    save(async () => {
      must(await supabase.from("profiles").update({ weekly_goal_minutes: minutes }).eq("id", profile.id));
      await refreshProfile();
    });
  const keepLanguage = (uiLanguage: UiLanguage) => void save(() => saveSettings({ ...settings, uiLanguage }));
  function leave() {
    if (hasDrafts() && !confirm(t("signOutAsk"))) return;
    void signOut();
  }

  const today = localDay();
  const goal = profile.weekly_goal_minutes;
  const week = Math.round(weekSeconds(days, today) / 60);
  const streak = computeStreak(days, today);

  return (
    <div className="space-y-6">
      <TopBar title={t("nav.me")}>
        <UiLanguages onChange={keepLanguage} />
      </TopBar>
      <ErrorNote message={err} onRetry={load} />

      <section className="flex flex-col items-center gap-4">
        <Ring value={week / goal} className="size-44">
          <span className="text-5xl font-black tabular-nums">{week}</span>
          <span className="text-sm font-bold text-muted">{t("week.goal", { goal })}</span>
        </Ring>
        <div className="grid w-full grid-cols-3 gap-2" role="group" aria-label={t("goal")}>
          {[...new Set([...GOALS, goal])].sort((a, b) => a - b).slice(0, 4).map((g) => (
            <button key={g} onClick={() => setGoal(g)} aria-pressed={g === goal} className={`btn flex-col gap-0 py-2 ${g === goal ? "btn-primary" : ""}`}>
              <span className="text-xl">{g}′</span>
              <span className="text-xs opacity-75">{t("goal.day", { n: Math.round(g / 7) })}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <Fact icon={Flame} color="text-build" value={streak.current} label={t("streak", { n: streak.current })} />
        <Fact icon={Shield} color="text-listen" value={streak.shields} label={t("shields", { n: streak.shields })} />
        <Fact icon={Layers} color="text-accent" value={m ? m.cards.review : "–"} label={t("me.cards")} />
        <Fact icon={BookHeart} color="text-recite" value={m ? m.texts.memorized : "–"} label={t("me.byHeart")} />
      </section>

      <nav className="grid gap-2">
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
