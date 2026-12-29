import { describe, expect, it, vi } from "vitest";
import type { Stop } from "@/lib/path";

vi.mock("@/lib/supabase", () => ({ supabase: {}, must: (r: { data: unknown }) => r.data }));
vi.mock("@/lib/sync", () => ({ outbox: () => ({ pending: () => [] }) }));
const { afterStop, currentStop, movedTo, nextStep, placeOfYours } = await import("@/lib/path");


const stop = (position: number, extra: Partial<Stop> = {}): Stop => ({
  id: `${position}`, part: "basics", title: "", titles: {}, level: 1, position, cover_path: null, emoji: null, textId: null, steps: {}, ...extra,
});
const DONE = { listen: true, understand: true, build: true } as const;

it("a text is finished with its three steps: writing and by heart are never asked for", () => {
  expect(nextStep({ listen: true })).toBe("understand");
  expect(nextStep(DONE)).toBeNull();
});

describe("where the path goes on", () => {
  const yours = placeOfYours("2026-12-28T10:00:00Z");
  /** Four lessons and, at the end, something of yours. `done`: the ones that are finished. */
  const path = (...done: number[]) => [1, 2, 3, 4, yours].map((p) => stop(p, { textId: `t${p}`, steps: done.includes(p) ? DONE : {}, ...(p === yours && { part: "mine" as const }) }));

  it("is never interrupted by what you bring: that goes after all of Gentag's", () => {
    expect(yours).toBeGreaterThan(10_000);
    expect(yours).toBeLessThan(2 ** 31);
    expect(path(1)[currentStop(path(1), 0)].position).toBe(2);
    expect(path(1, 2, 3, 4)[currentStop(path(1, 2, 3, 4), 0)].position).toBe(yours);
    expect(currentStop(path(1, 2, 3, 4, yours), 0)).toBe(-1);
  });
  it("is the next one when you skip, up to the very last", () => {
    const stops = path(1);
    expect(currentStop(stops, afterStop(stops, 1))).toBe(2);
    expect(currentStop(stops, afterStop(stops, 3))).toBe(4);
    expect(currentStop(stops, afterStop(stops, 4))).toBe(-1);
  });
  it("is the lesson you jump to, forwards or back to one you skipped", () => {
    expect(movedTo(path(1), 0, "t4")).toBe(4);
    expect(movedTo(path(1, 4), 4, "t2")).toBe(2);
    // One you had left is made up for, and it goes on where you were.
    expect(currentStop(path(1, 2, 3), 2)).toBe(3);
  });
  it("doesn't move for the one that was next, for going over an old one, or for a text that isn't in it", () => {
    for (const id of ["t2", "t1", "other"]) expect(movedTo(path(1), 0, id), id).toBeNull();
  });
  it("waits for you while you do something of yours, unless that is where you already were", () => {
    expect(movedTo(path(1), 0, `t${yours}`)).toBeNull();
    const two = [...path(1, 2, 3, 4), stop(yours + 60, { textId: "new", part: "mine" })];
    expect(movedTo(two, 0, "new")).toBe(yours + 60);
  });
});
