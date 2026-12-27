"use client";

import { BookHeart, Check, CircleCheckBig, Clock, Feather, FileText, Flag, Flame, Gift, Shapes, Sparkles, Star, Target as Aim, TreeDeciduous, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import Ring from "@/components/Ring";
import { Sheet } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { isMet, pointsFor, type Game, type Medal, type MedalKind, type Quest, type QuestKind } from "@/lib/game";

const QUEST_LOOK: Record<QuestKind, { icon: LucideIcon; color: string; label: Key }> = {
  minutes: { icon: Clock, color: "var(--listen)", label: "quest.minutes" },
  steps: { icon: Flag, color: "var(--accent)", label: "quest.steps" },
  right: { icon: Aim, color: "var(--produce)", label: "quest.right" },
  answers: { icon: CircleCheckBig, color: "var(--understand)", label: "quest.answers" },
  points: { icon: Star, color: "var(--recite)", label: "quest.points" },
  kinds: { icon: Shapes, color: "var(--build)", label: "quest.kinds" },
};

/** The three of the day at a glance; tapping them says what they are. */
export function Quests({ quests }: { quests: Quest[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const met = quests.filter(isMet).length;
  const all = met === quests.length;
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={`${t("quests")}: ${met}/${quests.length}`}
        className="flex w-full items-center justify-center gap-4 rounded-2xl border-2 border-border bg-surface px-4 py-1.5">
        {quests.map((q) => <QuestRing key={q.kind} quest={q} />)}
        <span className="h-px flex-1 bg-border" />
        <Gift className={`size-8 ${all ? "animate-bob text-recite" : "text-border"}`} strokeWidth={2.4} />
      </button>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <h2 className="h1 mb-4 text-center">{t("quests")}</h2>
          <QuestList quests={quests} />
        </Sheet>
      )}
    </>
  );
}

function QuestRing({ quest, big = false }: { quest: Quest; big?: boolean }) {
  const { icon: Icon, color } = QUEST_LOOK[quest.kind];
  const met = isMet(quest);
  return (
    <Ring value={quest.have / quest.goal} color={color} className={big ? "size-14 shrink-0" : "size-10 shrink-0"} width={11}>
      {met ? <Check className={big ? "size-7" : "size-5"} strokeWidth={4} style={{ color }} /> : <Icon className={big ? "size-6" : "size-4"} strokeWidth={2.6} style={{ color }} />}
    </Ring>
  );
}

export function QuestList({ quests }: { quests: Quest[] }) {
  const t = useT();
  return (
    <ul className="grid grid-cols-1 gap-3">
      {quests.map((q) => (
        <li key={q.kind} className="flex items-center gap-4">
          <QuestRing quest={q} big />
          <span className="flex-1 font-extrabold leading-tight">{t(QUEST_LOOK[q.kind].label, { n: q.goal })}</span>
          <span className="font-black tabular-nums text-muted">{q.have}/{q.goal}</span>
        </li>
      ))}
    </ul>
  );
}

/** The level and how far the next one is. */
export function LevelBar({ game }: { game: Game }) {
  const t = useT();
  const from = pointsFor(game.level);
  const to = pointsFor(game.level + 1);
  return (
    <div className="panel flex items-center gap-4 p-3" aria-label={`${t("game.level", { n: game.level })}. ${t("game.points", { n: game.points })}`}>
      <LevelStar n={game.level} />
      <div className="flex-1 space-y-1.5">
        <div className="flex items-baseline justify-between font-extrabold">
          <span className="text-lg">{t("game.level", { n: game.level })}</span>
          <span className="text-sm tabular-nums text-muted">{t("game.points", { n: game.points })}</span>
        </div>
        <div className="h-3.5 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-recite transition-[width] duration-700" style={{ width: `${Math.max(3, ((game.points - from) / (to - from)) * 100)}%` }} />
        </div>
      </div>
    </div>
  );
}

export function LevelStar({ n, className = "size-14" }: { n: number; className?: string }) {
  return (
    <span className={`relative flex shrink-0 items-center justify-center ${className}`}>
      <Star className="absolute inset-0 size-full fill-recite text-recite" strokeWidth={1.5} strokeLinejoin="round" />
      <span className="relative mt-[6%] text-lg font-black tabular-nums text-[#3a2c00]">{n}</span>
    </span>
  );
}

const MEDAL_LOOK: Record<MedalKind, { icon: LucideIcon; color: string; name: Key; goal: Key }> = {
  streak: { icon: Flame, color: "var(--build)", name: "medal.streak", goal: "medal.streak.goal" },
  time: { icon: Clock, color: "var(--listen)", name: "medal.time", goal: "medal.time.goal" },
  quests: { icon: Gift, color: "var(--recite)", name: "medal.quests", goal: "medal.quests.goal" },
  steps: { icon: Flag, color: "var(--accent)", name: "medal.steps", goal: "medal.steps.goal" },
  perfect: { icon: Sparkles, color: "var(--understand)", name: "medal.perfect", goal: "medal.perfect.goal" },
  heart: { icon: BookHeart, color: "var(--recite)", name: "medal.heart", goal: "medal.heart.goal" },
  words: { icon: TreeDeciduous, color: "var(--accent)", name: "medal.words", goal: "medal.words.goal" },
  writing: { icon: Feather, color: "var(--produce)", name: "medal.writing", goal: "medal.writing.goal" },
  own: { icon: FileText, color: "var(--listen)", name: "medal.own", goal: "medal.own.goal" },
};

/** Hours once there are some: nobody thinks of 600 minutes. */
const goalText = (t: ReturnType<typeof useT>, m: Medal, n: number) =>
  m.kind === "time" && n >= 60 ? t("medal.hours.goal", { n: n / 60 }) : t(MEDAL_LOOK[m.kind].goal, { n });

export function Medals({ medals }: { medals: Medal[] }) {
  const t = useT();
  const [open, setOpen] = useState<Medal | null>(null);
  const whole = open && open.tier === open.tiers;
  return (
    <>
      <div className="grid grid-cols-3 gap-x-2 gap-y-4">
        {medals.map((m) => (
          <button key={m.kind} onClick={() => setOpen(m)} className="flex flex-col items-center gap-1.5 active:translate-y-0.5">
            <MedalFace medal={m} />
            <span className={`text-center text-xs font-extrabold leading-tight ${m.tier ? "" : "text-muted"}`}>{t(MEDAL_LOOK[m.kind].name)}</span>
          </button>
        ))}
      </div>
      {open && (
        <Sheet onClose={() => setOpen(null)}>
          <div className="flex flex-col items-center gap-3 pb-4 text-center">
            <MedalFace medal={open} className="size-32" />
            <h2 className="h1">{t(MEDAL_LOOK[open.kind].name)}</h2>
            <p className="font-bold text-muted">{goalText(t, open, open.goal)}</p>
            <p className="text-lg font-black tabular-nums">{whole ? <Check className="size-8 text-accent" strokeWidth={4} /> : `${open.have} / ${open.goal}`}</p>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Grey until it is earned. The ring says how far the next one is; the dots, how many you have. */
export function MedalFace({ medal, className = "size-20" }: { medal: Medal; className?: string }) {
  const { icon: Icon, color } = MEDAL_LOOK[medal.kind];
  const on = medal.tier > 0;
  const share = medal.tier === medal.tiers ? 1 : (medal.have - medal.from) / (medal.goal - medal.from);
  return (
    <span className={`relative ${className}`}>
      <Ring value={share} color={color} width={8} className="size-full" />
      <span className="absolute inset-[14%] flex items-center justify-center rounded-full" style={{ background: on ? color : "var(--border)" }}>
        <Icon className={`size-1/2 ${on ? "text-surface" : "text-muted"}`} strokeWidth={2.4} />
      </span>
      {on && (
        <span className="absolute -bottom-1 end-0 flex h-[30%] min-w-[30%] items-center justify-center rounded-full border-2 border-background bg-foreground px-1 text-xs font-black text-background">{medal.tier}</span>
      )}
    </span>
  );
}

/** What has just been won, all at once: one tap and on you go. */
export function Winnings({ level, medals }: { level: number | null; medals: Medal[] }) {
  const t = useT();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 py-6 text-center">
      {level && (
        <div className="flex animate-pop flex-col items-center gap-2">
          <LevelStar n={level} className="size-36 [&>span]:text-5xl" />
          <h1 className="text-3xl font-black">{t("game.level", { n: level })}</h1>
        </div>
      )}
      {medals.length > 0 && (
        <div className="flex flex-wrap justify-center gap-6">
          {medals.map((m) => (
            <div key={m.kind} className="flex w-32 animate-pop flex-col items-center gap-2">
              <MedalFace medal={{ ...m, have: 1, goal: 1, from: 0 }} className={medals.length > 2 ? "size-20" : "size-28"} />
              <span className="font-black leading-tight">{t(MEDAL_LOOK[m.kind].name)}</span>
              <span className="text-sm font-bold leading-tight text-muted">{goalText(t, m, m.from)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const PAPERS = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 61) % 100,
  delay: ((i * 37) % 60) / 100,
  lasts: 2 + ((i * 53) % 120) / 100,
  color: ["var(--listen)", "var(--understand)", "var(--build)", "var(--produce)", "var(--recite)", "var(--accent)"][i % 6],
  turn: (i * 97) % 360,
}));

/** It falls once and goes away. */
export function Confetti() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setOn(false), 4500);
    return () => clearTimeout(timer);
  }, []);
  if (!on) return null;
  return (
    <div aria-hidden className="confetti pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {PAPERS.map((p, i) => (
        <span key={i} className="absolute -top-4 h-4 w-2.5 rounded-sm"
          style={{ left: `${p.left}%`, background: p.color, rotate: `${p.turn}deg`, animation: `fall ${p.lasts}s ${p.delay}s ease-in both` }} />
      ))}
    </div>
  );
}
