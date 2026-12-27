"use client";

import { ArrowLeft, ChevronRight, Clock, Flame, Star, Target as Aim } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import Cactus from "@/components/Cactus";
import { Confetti, Quests, Winnings } from "@/components/game";
import { ReminderOffer } from "@/components/Reminder";
import Ring from "@/components/Ring";
import { chime } from "@/lib/chimes";
import { loadGame, newsSince, type Game } from "@/lib/game";
import { useT } from "@/lib/i18n";
import { localDay, weekSeconds } from "@/lib/progress";
import { outbox } from "@/lib/sync";
import type { TextStep } from "@/lib/types";

/** What it has won you, how it went, how the day and the week are going, and one thing to do next. */
export default function Summary({ before, scores, empty, home, onBack, onAgain }: {
  /** The game when the session started. */
  before: Game | null;
  scores: { step: TextStep; score: number }[];
  empty: boolean;
  /** Where the session was started. */
  home: string;
  /** To the last card, in case it was a slip. */
  onBack: (() => void) | null;
  onAgain: () => void;
}) {
  const t = useT();
  const { profile } = useApp();
  const [game, setGame] = useState<Game | null>(null);
  const [seen, setSeen] = useState(false);
  const rung = useRef(false);
  useEffect(() => {
    let alive = true;
    // The minutes of this session may still be on their way.
    void Promise.race([outbox().flush(), new Promise((r) => setTimeout(r, 4000))])
      .then(loadGame)
      .then((g) => alive && setGame(g), () => {});
    return () => {
      alive = false;
    };
  }, []);

  const news = before && game ? newsSince(before, game) : null;
  const won = !!news && (!!news.level || news.medals.length > 0);
  useEffect(() => {
    if (!game || empty || rung.current) return;
    rung.current = true;
    chime(won ? "level" : "done");
  }, [game, won, empty]);

  const today = localDay();
  const minutes = Math.round((game?.days.find((d) => d.day === today)?.seconds ?? 0) / 60);
  const week = game ? weekSeconds(game.days, today) / 60 : 0;
  const goal = profile.weekly_goal_minutes;
  const enough = minutes >= Math.ceil(goal / 7) || empty;
  const streak = game?.streak;
  const tested = scores.filter((s) => s.step !== "listen");
  const best = tested.length ? Math.round((tested.reduce((n, s) => n + s.score, 0) / tested.length) * 100) : null;

  const again = !empty && <button className={`btn btn-big ${enough ? "" : "btn-primary"}`} onClick={onAgain}>{t(enough ? "summary.more" : "continue")} <ChevronRight className="size-6" /></button>;
  const leave = <Link className={`btn btn-big ${enough ? "btn-primary" : ""}`} href={home} replace>{t(enough ? "done" : "summary.later")}</Link>;
  if (won && !seen)
    return (
      <div className="flex flex-1 flex-col pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <Confetti />
        <Cactus className="mx-auto mt-10 size-28 animate-bob" mood="happy" />
        <Winnings level={news.level} medals={news.medals} />
        <button className="btn btn-primary btn-big" onClick={() => setSeen(true)}>{t("continue")}</button>
      </div>
    );
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center gap-6 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-8 text-center">
      {onBack && <button className="btn btn-ghost btn-icon absolute -start-2 top-1.5" onClick={onBack} aria-label={t("previous")}><ArrowLeft className="size-7" strokeWidth={2.6} /></button>}
      {news?.allQuests && <Confetti />}
      <Cactus className="size-32 animate-bob" mood="happy" />
      <h1 className="text-3xl font-black">{t(empty ? "summary.nothing" : enough ? "summary.today" : "summary.well")}</h1>
      <Ring value={week / goal} className="size-40">
        <span className="text-3xl font-black tabular-nums">{Math.round(week)}</span>
        <span className="text-sm font-bold text-muted">/ {goal} min</span>
      </Ring>
      <div className="flex flex-wrap justify-center gap-2">
        {!!news?.points && <Fact icon={<Star className="size-6 fill-recite text-recite" />} value={`+${news.points}`} label={t("points", { n: news.points })} />}
        <Fact icon={<Clock className="size-6 text-listen" />} value={`${minutes || "<1"} min`} label={t("summary.minutes")} />
        {best !== null && <Fact icon={<Aim className="size-6 text-produce" />} value={`${best} %`} label={t("summary.first")} />}
        {!!streak?.current && <Fact icon={<Flame className="size-6 text-build" />} value={String(streak.current)} label={t("streak", { n: streak.current })} />}
      </div>
      {game && <div className="w-full"><Quests quests={game.quests} /></div>}
      {!empty && <ReminderOffer />}
      <div className="mt-auto w-full space-y-3">{enough ? <>{leave}{again}</> : <>{again}{leave}</>}</div>
    </div>
  );
}

function Fact({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="panel flex min-w-20 flex-col items-center gap-0.5 px-2.5 py-2.5">
      {icon}
      <span className="text-xl font-black tabular-nums">{value}</span>
      <span className="text-xs font-bold text-muted">{label}</span>
    </div>
  );
}
