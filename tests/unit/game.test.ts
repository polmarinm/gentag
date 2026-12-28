import { describe, expect, it } from "vitest";
import { gameOf, goalOn, isFull, levelOf, newsSince, pointsFor, ringsOf, type Totals } from "@/lib/game";
import { addDays, type PracticeDay } from "@/lib/progress";

const day = (day: string, over: Partial<PracticeDay> = {}): PracticeDay =>
  ({ day, seconds: 800, points: 60, answers: 30, right: 12, steps: 1, perfect: 0, words: 0, kinds: 3, ...over });
const NONE: Totals = { solid: 0, by_heart: 0, own_texts: 0 };
const TODAY = "2026-12-27";
const ME = { weekly_goal_minutes: 90 };

describe("levels", () => {
  it("starts at one and each takes a bit more", () => {
    expect([0, 49, 50, 149, 150, 300].map(levelOf)).toEqual([1, 1, 2, 2, 3, 4]);
    for (let n = 1; n < 60; n++) {
      expect(levelOf(pointsFor(n))).toBe(n);
      expect(levelOf(pointsFor(n + 1) - 1)).toBe(n);
    }
  });
});

describe("the three rings", () => {
  it("come from the weekly goal", () => {
    expect([90, 210, 420].map((w) => ringsOf(w, undefined).map((r) => r.goal))).toEqual([[13, 20, 3], [30, 45, 3], [60, 90, 3]]);
  });
  it("count whole minutes, and more than what was asked for", () => {
    const [minutes, answers] = ringsOf(90, day(TODAY, { seconds: 179 }));
    expect(minutes).toEqual({ kind: "minutes", goal: 13, have: 2 });
    expect([answers.have, isFull(answers), isFull(minutes)]).toEqual([30, true, false]);
  });
  it("are judged by the goal there was that day", () => {
    const learner = { weekly_goal_minutes: 420, goal_history: { "0001-01-01": 90, "2026-12-27": 420 } };
    expect([addDays(TODAY, -1), TODAY, addDays(TODAY, 1)].map((d) => goalOn(learner, d))).toEqual([90, 420, 420]);
    expect(goalOn({ weekly_goal_minutes: 210 }, TODAY)).toBe(210);
    const yesterday = day(addDays(TODAY, -1), { seconds: 800 });
    expect(gameOf([yesterday], NONE, TODAY, learner).points).toBe(gameOf([yesterday], NONE, TODAY, ME).points);
  });
});

describe("the game", () => {
  it("is empty before starting", () => {
    const g = gameOf([], NONE, TODAY, ME);
    expect(g).toMatchObject({ points: 0, level: 1 });
    expect(g.medals.every((m) => m.tier === 0)).toBe(true);
  });
  it("adds the points of the rings that are full", () => {
    const g = gameOf([day(TODAY)], NONE, TODAY, ME);
    expect(g.points).toBe(60 + 30);
    expect(g.level).toBe(2);
  });
  it("yesterday's points don't change today", () => {
    const yesterday = day(addDays(TODAY, -1));
    const before = gameOf([yesterday], NONE, TODAY, ME).points;
    expect(gameOf([yesterday, day(TODAY, { seconds: 10, points: 0, answers: 0, right: 0, steps: 0, kinds: 0 })], NONE, TODAY, ME).points).toBe(before);
  });
  it("tells what a session has brought, and only that", () => {
    const old = [day(addDays(TODAY, -1), { steps: 1 })];
    const before = gameOf(old, NONE, TODAY, ME);
    const now = gameOf([...old, day(TODAY, { perfect: 1 })], { ...NONE, by_heart: 1 }, TODAY, ME);
    const news = newsSince(before, now);
    expect(news.points).toBe(90);
    expect(news.allRings).toBe(true);
    expect(news.medals.map((m) => m.kind)).toEqual(["perfect", "heart"]);
    expect(newsSince(now, now)).toEqual({ points: 0, level: null, medals: [], allRings: false });
  });
  it("a medal says how far the next one is", () => {
    const words = gameOf([], { ...NONE, solid: 70 }, TODAY, ME).medals.find((m) => m.kind === "words")!;
    expect(words).toMatchObject({ tier: 2, from: 50, goal: 150, have: 70 });
  });
});
