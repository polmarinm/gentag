import { describe, expect, it, vi } from "vitest";
import type { Done, Stop } from "@/lib/path";
import type { Progress, Steps } from "@/lib/types";

vi.mock("@/lib/supabase", () => ({ supabase: {}, must: (r: { data: unknown }) => r.data }));
let waiting: unknown[] = [];
vi.mock("@/lib/sync", () => ({ outbox: () => ({ pending: () => waiting }) }));
const { afterStop, currentStop, isDone, movedTo, nextTurn, placeOfYours, progressOf } = await import("@/lib/path");

const all = (whole: Steps): Progress => ({ whole, lessons: [] });

const stop = (position: number, extra: Partial<Stop> = {}): Stop => ({
  id: `${position}`, part: "basics", title: "", titles: {}, level: 1, position, cover_path: null, emoji: null, textId: null, progress: all({}), ...extra,
});
const DONE = { listen: true, understand: true, build: true } as const;

it("a text is finished with its three steps: writing and by heart are never asked for", () => {
  expect(nextTurn(all({ listen: true }))).toMatchObject({ step: "understand", lesson: 0 });
  expect(nextTurn(all(DONE))).toBeNull();
});

describe("a long text of yours", () => {
  /** `lessons`: the one each sentence has been given, or null. */
  const text = (lessons: (number | null)[], steps: [number, ...(keyof Steps)[]][] = []): Done => ({
    pieces: lessons.map((lesson) => ({ lesson })), text_steps: steps.flatMap(([lesson, ...done]) => done.map((step) => ({ lesson, step }))),
  });
  const none = (n: number) => Array<null>(n).fill(null);
  const CORE = ["listen", "understand", "build"] as const;

  it("goes by lessons, and a short one doesn't", () => {
    expect(progressOf("t", text(none(6))).lessons).toEqual([]);
    expect(progressOf("t", text(none(7))).lessons.map((l) => l.n)).toEqual([1, 2]);
    expect(progressOf("t", text([1, 1, 1, 1, 1, ...none(8)])).lessons).toHaveLength(3);
  });
  it("goes on lesson by lesson, or in the one you are in", () => {
    const p = progressOf("t", text([1, 1, 1, 1, 2, 2, 2, 2, ...none(4)], [[1, ...CORE], [2, "listen"]]));
    expect(nextTurn(p)).toEqual({ step: "understand", lesson: 2, at: 2, of: 3 });
    expect(nextTurn(p, 3)).toEqual({ step: "listen", lesson: 3, at: 3, of: 3 });
    // The one you are in is over: back to the first that is missing.
    expect(nextTurn(p, 1)).toMatchObject({ lesson: 2 });
  });
  it("is finished with all its lessons, or with all of it at once", () => {
    const given = [1, 1, 1, 1, 2, 2, 2, 2];
    expect(isDone(progressOf("t", text(given, [[1, ...CORE]])))).toBe(false);
    expect(isDone(progressOf("t", text(given, [[1, ...CORE], [2, ...CORE]])))).toBe(true);
    expect(isDone(progressOf("t", text(none(8), [[0, ...CORE]])))).toBe(true);
    // A line added later is one more lesson.
    expect(nextTurn(progressOf("t", text([...given, null], [[1, ...CORE], [2, ...CORE]])))).toMatchObject({ lesson: 3, step: "listen" });
  });
  it("doesn't ask again for what was done with all of it", () => {
    const p = progressOf("t", text([1, 1, 1, 1, ...none(4)], [[0, "listen"], [1, "understand", "build"]]));
    expect(nextTurn(p)).toMatchObject({ step: "understand", lesson: 2 });
    expect(nextTurn(progressOf("t", text(none(8), [[0, "listen", "understand"]])))).toMatchObject({ step: "build", lesson: 1 });
  });
  it("counts what hasn't been sent yet, also from the app as it was before", () => {
    waiting = [{ type: "step", args: { p_text_id: "t", p_step: "listen", p_lesson: 1 } }, { type: "step", args: { p_text_id: "t", p_step: "build" } }, { type: "step", args: { p_text_id: "u", p_step: "recite" } }];
    const p = progressOf("t", text(none(8)));
    waiting = [];
    expect(p).toEqual({ whole: { build: true }, lessons: [{ n: 1, steps: { listen: true } }, { n: 2, steps: {} }] });
  });
});

describe("where the path goes on", () => {
  const yours = placeOfYours("2026-12-28T10:00:00Z");
  /** Four lessons and, at the end, something of yours. `done`: the ones that are finished. */
  const path = (...done: number[]) => [1, 2, 3, 4, yours].map((p) => stop(p, { textId: `t${p}`, progress: all(done.includes(p) ? DONE : {}), ...(p === yours && { part: "mine" as const }) }));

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
