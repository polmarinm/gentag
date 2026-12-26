import { describe, expect, it } from "vitest";
import { gameOf, isMet, levelOf, newsSince, pointsFor, questsOf, type Totals } from "@/lib/game";
import { addDays, type PracticeDay } from "@/lib/progress";

const day = (day: string, over: Partial<PracticeDay> = {}): PracticeDay =>
  ({ day, seconds: 600, points: 60, answers: 30, right: 12, steps: 1, perfect: 0, words: 0, kinds: 3, ...over });
const NONE: Totals = { solid: 0, by_heart: 0, own_texts: 0 };
const TODAY = "2026-12-27";

describe("levels", () => {
  it("starts at one and each takes a bit more", () => {
    expect([0, 49, 50, 149, 150, 300].map(levelOf)).toEqual([1, 1, 2, 2, 3, 4]);
    for (let n = 1; n < 60; n++) {
      expect(levelOf(pointsFor(n))).toBe(n);
      expect(levelOf(pointsFor(n + 1) - 1)).toBe(n);
    }
  });
});

describe("quests", () => {
  it("are three different ones, the same all day, and change with the days", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const kinds = questsOf(addDays(TODAY, i), false, undefined).map((q) => q.kind);
      expect(new Set(kinds).size).toBe(3);
      expect(kinds[0]).toBe("minutes");
      seen.add(kinds.join());
    }
    expect(seen.size).toBe(20);
    expect(questsOf(TODAY, false, undefined)).toEqual(questsOf(TODAY, false, undefined));
  });
  it("one ordinary session meets them all, whichever they are", () => {
    for (let i = 0; i < 20; i++) {
      const d = addDays(TODAY, i);
      expect(questsOf(d, false, day(d)).every(isMet)).toBe(true);
    }
  });
  it("the first day asks for less", () => {
    expect(questsOf(TODAY, true, day(TODAY, { seconds: 180, right: 5 })).every(isMet)).toBe(true);
  });
  it("never shows more than what it asks for", () => {
    expect(questsOf(TODAY, false, day(TODAY, { seconds: 9000 }))[0]).toEqual({ kind: "minutes", goal: 5, have: 5 });
  });
});

describe("the game", () => {
  it("is empty before starting", () => {
    const g = gameOf([], NONE, TODAY);
    expect(g).toMatchObject({ points: 0, level: 1 });
    expect(g.medals.every((m) => m.tier === 0)).toBe(true);
  });
  it("adds the points of the quests met", () => {
    const g = gameOf([day(TODAY)], NONE, TODAY);
    expect(g.points).toBe(60 + 30);
    expect(g.level).toBe(2);
  });
  it("yesterday's points don't change today", () => {
    const yesterday = day(addDays(TODAY, -1));
    const before = gameOf([yesterday], NONE, TODAY).points;
    expect(gameOf([yesterday, day(TODAY, { seconds: 10, points: 0, answers: 0, right: 0, steps: 0, kinds: 0 })], NONE, TODAY).points).toBe(before);
  });
  it("tells what a session has brought, and only that", () => {
    const old = [day(addDays(TODAY, -1), { steps: 1 })];
    const before = gameOf(old, NONE, TODAY);
    const now = gameOf([...old, day(TODAY, { perfect: 1 })], { ...NONE, by_heart: 1 }, TODAY);
    const news = newsSince(before, now);
    expect(news.points).toBe(90);
    expect(news.allQuests).toBe(true);
    expect(news.medals.map((m) => m.kind)).toEqual(["perfect", "heart"]);
    expect(newsSince(now, now)).toEqual({ points: 0, level: null, medals: [], allQuests: false });
  });
  it("a medal says how far the next one is", () => {
    const words = gameOf([], { ...NONE, solid: 70 }, TODAY).medals.find((m) => m.kind === "words")!;
    expect(words).toMatchObject({ tier: 2, from: 50, goal: 150, have: 70 });
  });
});
