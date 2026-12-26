"use client";

import { ChevronRight, Clock, Flame, Target as Aim } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import Parrot from "@/components/Parrot";
import Ring from "@/components/Ring";
import { useT } from "@/lib/i18n";
import { loadPracticeDays } from "@/lib/practice";
import { computeStreak, localDay, weekSeconds, type PracticeDay } from "@/lib/progress";
import { outbox } from "@/lib/sync";
import type { TextStep } from "@/lib/types";

/** How it went, how the day and the week are going, and one thing to do next. */
export default function Summary({ scores, empty, onAgain }: { scores: { step: TextStep; score: number }[]; empty: boolean; onAgain: () => void }) {
  const t = useT();
  const { profile } = useApp();
  const [days, setDays] = useState<PracticeDay[] | null>(null);
  useEffect(() => {
    let alive = true;
    // The minutes of this session may still be on their way.
    void Promise.race([outbox().flush(), new Promise((r) => setTimeout(r, 4000))])
      .then(() => loadPracticeDays())
      .then((d) => alive && setDays(d), () => {});
    return () => {
      alive = false;
    };
  }, []);

  const today = localDay();
  const minutes = Math.round((days?.find((d) => d.day === today)?.seconds ?? 0) / 60);
  const week = days ? weekSeconds(days, today) / 60 : 0;
  const goal = profile.weekly_goal_minutes;
  const enough = minutes >= Math.ceil(goal / 7) || empty;
  const streak = days ? computeStreak(days, today) : null;
  const tested = scores.filter((s) => s.step !== "listen");
  const best = tested.length ? Math.round((tested.reduce((n, s) => n + s.score, 0) / tested.length) * 100) : null;

  const again = !empty && <button className={`btn btn-big ${enough ? "" : "btn-primary"}`} onClick={onAgain}>{t(enough ? "summary.more" : "continue")} <ChevronRight className="size-6" /></button>;
  const home = <Link className={`btn btn-big ${enough ? "btn-primary" : ""}`} href="/">{t(enough ? "done" : "summary.later")}</Link>;
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-7 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-8 text-center">
      <Parrot className="size-36 animate-bob" mood="happy" />
      <h1 className="text-3xl font-black">{t(empty ? "summary.nothing" : enough ? "summary.today" : "summary.well")}</h1>
      <Ring value={week / goal} className="size-40">
        <span className="text-3xl font-black tabular-nums">{Math.round(week)}</span>
        <span className="text-sm font-bold text-muted">/ {goal} min</span>
      </Ring>
      <div className="flex flex-wrap justify-center gap-3">
        <Fact icon={<Clock className="size-6 text-listen" />} value={`${minutes} min`} label={t("summary.minutes")} />
        {best !== null && <Fact icon={<Aim className="size-6 text-produce" />} value={`${best} %`} label={t("summary.first")} />}
        {!!streak?.current && <Fact icon={<Flame className="size-6 text-build" />} value={String(streak.current)} label={t("streak", { n: streak.current })} />}
      </div>
      <div className="mt-auto w-full space-y-3">{enough ? <>{home}{again}</> : <>{again}{home}</>}</div>
    </div>
  );
}

function Fact({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="panel flex min-w-24 flex-col items-center gap-0.5 px-3 py-3">
      {icon}
      <span className="text-xl font-black tabular-nums">{value}</span>
      <span className="text-xs font-bold text-muted">{label}</span>
    </div>
  );
}
