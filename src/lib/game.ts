/**
 * Points, levels, quests and medals. Nothing here is stored: it is all worked
 * out from the days practised, so it can never disagree with them.
 */
import { loadPracticeDays } from "./practice";
import { computeStreak, localDay, type PracticeDay, type Streak } from "./progress";
import { supabase, must } from "./supabase";

export type Totals = { solid: number; by_heart: number; own_texts: number };

export async function loadGame(): Promise<Game> {
  const [days, totals] = await Promise.all([loadPracticeDays(), supabase.rpc("game_totals").then((r) => must(r) as Totals)]);
  return gameOf(days, totals, localDay());
}

// ───────────── levels ─────────────

/** Each level takes 50 points more than the one before. */
export const pointsFor = (level: number) => 25 * level * (level - 1);
export const levelOf = (points: number) => Math.floor((1 + Math.sqrt(1 + (4 * points) / 25)) / 2);

// ───────────── quests ─────────────

export type QuestKind = "minutes" | "steps" | "right" | "answers" | "points" | "kinds";
export type Quest = { kind: QuestKind; goal: number; have: number };

/** All of them can be done on any day, with cards due or without. */
const EXTRA: { kind: QuestKind; goal: number }[] = [
  { kind: "answers", goal: 20 },
  { kind: "steps", goal: 1 },
  { kind: "right", goal: 10 },
  { kind: "points", goal: 50 },
  { kind: "kinds", goal: 3 },
];
const FIRST_DAY: { kind: QuestKind; goal: number }[] = [
  { kind: "minutes", goal: 3 },
  { kind: "steps", goal: 1 },
  { kind: "right", goal: 5 },
];
export const QUEST_POINTS = 10;

/** Three a day, the same all day long and whoever looks. */
export function questsOf(day: string, isFirst: boolean, done: PracticeDay | undefined): Quest[] {
  const n = Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  const a = n % EXTRA.length;
  const b = (a + 1 + (Math.floor(n / EXTRA.length) % (EXTRA.length - 1))) % EXTRA.length;
  const quests = isFirst ? FIRST_DAY : [{ kind: "minutes" as const, goal: 5 }, EXTRA[a], EXTRA[b]];
  return quests.map((q) => {
    const have = !done ? 0 : q.kind === "minutes" ? Math.floor(done.seconds / 60) : done[q.kind];
    return { ...q, have: Math.min(q.goal, have) };
  });
}
export const isMet = (q: Quest) => q.have >= q.goal;

// ───────────── medals ─────────────

export type MedalKind = "streak" | "time" | "quests" | "steps" | "perfect" | "heart" | "words" | "writing" | "own";
/** `tier`: how many of its goals are met. `goal`: the next one, or the last if there are no more. */
export type Medal = { kind: MedalKind; have: number; tier: number; tiers: number; goal: number; from: number };

const MEDALS: Record<MedalKind, number[]> = {
  streak: [3, 7, 14, 30, 60, 100, 365],
  /** Minutes. */
  time: [10, 60, 300, 600, 1500, 3000, 6000],
  quests: [1, 7, 30, 100, 300],
  steps: [1, 10, 50, 100, 250],
  perfect: [1, 10, 50, 150],
  heart: [1, 3, 10, 25, 50],
  words: [10, 50, 150, 500, 1000, 2500],
  writing: [20, 200, 1000, 5000],
  own: [1, 5, 20, 50],
};

function medal(kind: MedalKind, have: number): Medal {
  const goals = MEDALS[kind];
  const tier = goals.filter((g) => have >= g).length;
  return { kind, have, tier, tiers: goals.length, goal: goals[Math.min(tier, goals.length - 1)], from: tier ? goals[tier - 1] : 0 };
}

// ───────────── all together ─────────────

export type Game = { days: PracticeDay[]; streak: Streak; points: number; level: number; quests: Quest[]; medals: Medal[] };

export function gameOf(days: PracticeDay[], totals: Totals, today: string): Game {
  const first = days.find((d) => d.seconds >= 60)?.day ?? today;
  const past = days.map((d) => ({ d, met: questsOf(d.day, d.day <= first, d).filter(isMet).length }));
  const points = past.reduce((n, { d, met }) => n + d.points + met * QUEST_POINTS, 0);
  const sum = (key: "seconds" | "steps" | "perfect" | "words") => days.reduce((n, d) => n + d[key], 0);
  const streak = computeStreak(days, today);
  return {
    days,
    streak,
    points,
    level: levelOf(points),
    quests: questsOf(today, today <= first, days.find((d) => d.day === today)),
    medals: [
      medal("streak", streak.best),
      medal("time", Math.floor(sum("seconds") / 60)),
      medal("quests", past.filter(({ met }) => met === 3).length),
      medal("steps", sum("steps")),
      medal("perfect", sum("perfect")),
      medal("heart", totals.by_heart),
      medal("words", totals.solid),
      medal("writing", sum("words")),
      medal("own", totals.own_texts),
    ],
  };
}

export type News = { points: number; level: number | null; medals: Medal[]; allQuests: boolean };

/** What a session has brought. */
export function newsSince(before: Game, now: Game): News {
  return {
    points: Math.max(0, now.points - before.points),
    level: now.level > before.level ? now.level : null,
    medals: now.medals.filter((m) => m.tier > (before.medals.find((b) => b.kind === m.kind)?.tier ?? 0)),
    allQuests: now.quests.every(isMet) && !before.quests.every(isMet),
  };
}
