/**
 * Points, levels, rings and medals. Nothing here is stored: it is all worked
 * out from the days practised, so it can never disagree with them.
 */
import { keys, recent } from "./cache";
import { daysQuery } from "./practice";
import { computeStreak, localDay, type PracticeDay, type Streak } from "./progress";
import { supabase, must } from "./supabase";
import type { Profile } from "./types";

export type Totals = { solid: number; by_heart: number; own_texts: number };

export const totalsQuery = { queryKey: keys.totals, queryFn: async () => must(await supabase.rpc("game_totals")) as Totals };

/** `maxAge`: how old it can be. With 0 it is asked again. */
export async function loadGame(learner: Learner, maxAge = 0): Promise<Game> {
  const [days, totals] = await Promise.all([recent(daysQuery, maxAge), recent(totalsQuery, maxAge)]);
  return gameOf(days, totals, localDay(), learner);
}

// ───────────── levels ─────────────

/** Each level takes 50 points more than the one before. */
export const pointsFor = (level: number) => 25 * level * (level - 1);
export const levelOf = (points: number) => Math.floor((1 + Math.sqrt(1 + (4 * points) / 25)) / 2);

// ───────────── the three rings of the day ─────────────

export type RingKind = "minutes" | "answers" | "kinds";
export type DayRing = { kind: RingKind; goal: number; have: number };
export const RING_POINTS = 10;

/** `goal_history`: from which day on each weekly goal counted, so that a new one doesn't judge the days gone by. */
export type Learner = Pick<Profile, "weekly_goal_minutes" | "goal_history">;
export function goalOn({ weekly_goal_minutes, goal_history }: Learner, day: string): number {
  const since = Object.keys(goal_history ?? {}).filter((d) => d <= day).sort().at(-1);
  return since ? goal_history![since] : weekly_goal_minutes;
}

export const minutesOf = (seconds: number) => Math.floor(seconds / 60);
export const minutesADay = (weekly: number) => Math.round(weekly / 7);

/** Always the same three: how long, how much and how varied. The first two come from the weekly goal. */
export function ringsOf(weekly: number, done: PracticeDay | undefined): DayRing[] {
  const minutes = minutesADay(weekly);
  return [
    { kind: "minutes", goal: minutes, have: minutesOf(done?.seconds ?? 0) },
    { kind: "answers", goal: Math.max(5, Math.round((minutes * 1.5) / 5) * 5), have: done?.answers ?? 0 },
    { kind: "kinds", goal: 3, have: done?.kinds ?? 0 },
  ];
}
export const isFull = (r: DayRing) => r.have >= r.goal;

// ───────────── medals ─────────────

export type MedalKind = "streak" | "time" | "rings" | "steps" | "perfect" | "heart" | "words" | "writing" | "own";
/** `tier`: how many of its goals are met. `goal`: the next one, or the last if there are no more. */
export type Medal = { kind: MedalKind; have: number; tier: number; tiers: number; goal: number; from: number };

const MEDALS: Record<MedalKind, number[]> = {
  streak: [3, 7, 14, 30, 60, 100, 365],
  /** Minutes. */
  time: [10, 60, 300, 600, 1500, 3000, 6000],
  rings: [1, 7, 30, 100, 300],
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

export type Game = { days: PracticeDay[]; streak: Streak; points: number; level: number; rings: DayRing[]; medals: Medal[] };

export function gameOf(days: PracticeDay[], totals: Totals, today: string, learner: Learner): Game {
  const past = days.map((d) => ({ d, full: ringsOf(goalOn(learner, d.day), d).filter(isFull).length }));
  const points = past.reduce((n, { d, full }) => n + d.points + full * RING_POINTS, 0);
  const sum = (key: "seconds" | "steps" | "perfect" | "words") => days.reduce((n, d) => n + d[key], 0);
  const streak = computeStreak(days, today);
  return {
    days,
    streak,
    points,
    level: levelOf(points),
    rings: ringsOf(goalOn(learner, today), days.find((d) => d.day === today)),
    medals: [
      medal("streak", streak.best),
      medal("time", minutesOf(sum("seconds"))),
      medal("rings", past.filter(({ full }) => full === 3).length),
      medal("steps", sum("steps")),
      medal("perfect", sum("perfect")),
      medal("heart", totals.by_heart),
      medal("words", totals.solid),
      medal("writing", sum("words")),
      medal("own", totals.own_texts),
    ],
  };
}

export type News = { points: number; level: number | null; medals: Medal[]; allRings: boolean };

/** What a session has brought. */
export function newsSince(before: Game, now: Game): News {
  return {
    points: Math.max(0, now.points - before.points),
    level: now.level > before.level ? now.level : null,
    medals: now.medals.filter((m) => m.tier > (before.medals.find((b) => b.kind === m.kind)?.tier ?? 0)),
    allRings: now.rings.every(isFull) && !before.rings.every(isFull),
  };
}
