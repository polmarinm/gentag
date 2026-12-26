import { describe, expect, it } from "vitest";
import { addDays, computeStreak, localDay, weekSeconds, weekStart } from "@/lib/progress";

const REST = { points: 0, answers: 0, right: 0, steps: 0, perfect: 0, words: 0, kinds: 1 };
const days = (from: string, pattern: string) =>
  [...pattern].flatMap((c, i) => (c === "x" ? [{ day: addDays(from, i), seconds: 300, ...REST }] : []));

describe("days and weeks", () => {
  it("uses the local day, not UTC", () => {
    expect(localDay(new Date(2026, 11, 26, 0, 30))).toBe("2026-12-26");
    expect(localDay(new Date(2026, 11, 26, 23, 59))).toBe("2026-12-26");
  });
  it("crosses months, years and clock changes", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-28", 1)).toBe("2027-03-29");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });
  it("weeks start on Monday", () => {
    expect(weekStart("2026-12-26")).toBe("2026-12-21"); // Saturday
    expect(weekStart("2026-12-27")).toBe("2026-12-21"); // Sunday
    expect(weekStart("2026-12-28")).toBe("2026-12-28"); // Monday
  });
  it("adds up only this week", () => {
    expect(weekSeconds(days("2026-12-19", "xxxxx"), "2026-12-23")).toBe(3 * 300);
  });
});

describe("computeStreak", () => {
  it("is zero without practice", () => {
    expect(computeStreak([], "2026-12-26")).toMatchObject({ current: 0, best: 0, practisedToday: false });
  });
  it("today not practised yet does not break it", () => {
    expect(computeStreak(days("2026-12-23", "xxx"), "2026-12-26")).toMatchObject({ current: 3, practisedToday: false });
  });
  it("a missed day without a shield breaks it", () => {
    expect(computeStreak(days("2026-12-20", "xxx.xx"), "2026-12-25")).toMatchObject({ current: 2, best: 3, shields: 0 });
  });
  it("seven days earn a shield that saves one missed day", () => {
    expect(computeStreak(days("2026-12-01", "xxxxxxx.x"), "2026-12-09")).toMatchObject({
      current: 8, shields: 0, savedDays: ["2026-12-08"],
    });
  });
  it("two shields at most, and a third missed day breaks it", () => {
    expect(computeStreak(days("2026-11-01", "x".repeat(28)), "2026-11-28").shields).toBe(2);
    expect(computeStreak(days("2026-11-01", "x".repeat(28) + "...x"), "2026-12-02").current).toBe(1);
    expect(computeStreak(days("2026-11-01", "x".repeat(28) + "..x"), "2026-12-01").current).toBe(29);
  });
  it("a few seconds do not count as a day", () => {
    expect(computeStreak([{ day: "2026-12-26", seconds: 20, ...REST }], "2026-12-26").current).toBe(0);
  });
});
