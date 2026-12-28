import { describe, expect, it, vi } from "vitest";
import type { CardRow } from "@/lib/types";

vi.mock("@/lib/supabase", () => ({ supabase: {}, must: (r: { data: unknown }) => r.data }));
const { gradeCard, Rating, State, formatInterval } = await import("@/lib/srs");

const fresh: CardRow = {
  id: "c", item_id: "i", direction: "recognition", due: "2026-12-26T08:00:00Z", stability: 0, difficulty: 0,
  scheduled_days: 0, learning_steps: 0, reps: 0, lapses: 0, state: 0, last_review: null, suspended: false, created_at: "2026-12-26T08:00:00Z",
};
const settings = { productionUnlockDays: 7 };

describe("gradeCard", () => {
  it("a new card comes back in minutes, and one more review is counted", () => {
    const now = new Date("2026-12-26T08:00:00Z");
    const { next } = gradeCard(fresh, Rating.Again, now, settings);
    expect(next.reps).toBe(1);
    expect(next.state).toBe(State.Learning);
    expect(new Date(next.due).getTime() - now.getTime()).toBeLessThan(10 * 60_000);
  });
  it("remembering spaces it out, forgetting brings it back", () => {
    let card = fresh;
    let now = new Date("2026-12-26T08:00:00Z");
    const gaps: number[] = [];
    for (let i = 0; i < 6; i++) {
      card = gradeCard(card, Rating.Good, now, settings).next;
      gaps.push(new Date(card.due).getTime() - now.getTime());
      now = new Date(card.due);
    }
    expect(gaps[5]).toBeGreaterThan(gaps[2]);
    const lapsed = gradeCard(card, Rating.Again, now, settings).next;
    expect(lapsed.lapses).toBe(card.lapses + 1);
    expect(new Date(lapsed.due).getTime() - now.getTime()).toBeLessThan(gaps[5]);
  });
  it("unlocks “say it” only for solid recognition cards", () => {
    let card = fresh;
    let now = new Date("2026-12-26T08:00:00Z");
    const unlocked: boolean[] = [];
    for (let i = 0; i < 6; i++) {
      const r = gradeCard(card, Rating.Good, now, settings);
      expect(r.unlocksProduction).toBe(r.next.state === State.Review && r.next.stability >= 7);
      unlocked.push(r.unlocksProduction);
      card = r.next;
      now = new Date(card.due);
    }
    expect(unlocked[0]).toBe(false);
    expect(unlocked[5]).toBe(true);
    expect(gradeCard({ ...card, direction: "production" }, Rating.Good, now, settings).unlocksProduction).toBe(false);
  });
});

it("formats intervals", () => {
  expect([30_000, 3 * 3600_000, 86400_000, 5 * 86400_000, 400 * 86400_000].map(formatInterval)).toEqual(["1 min", "3 h", "1 day", "5 days", "1 year"]);
});
