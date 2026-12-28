import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {}, must: (r: { data: unknown }) => r.data }));
vi.mock("@/lib/sync", () => ({ outbox: () => ({ pending: () => [] }) }));
const { currentStop, inOrder, nextPlace, nextStep } = await import("@/lib/path");
type Stop = Parameters<typeof inOrder>[0][number];

const stop = (position: number, extra: Partial<Stop> = {}): Stop => ({
  id: `${position}`, title: "", titles: {}, level: 1, position, cover_path: null, emoji: null, textId: null, steps: {}, ...extra,
});
const DONE = { listen: true, understand: true, build: true, produce: true } as const;

it("a text is finished with its four steps: by heart is never asked for", () => {
  expect(nextStep({ listen: true })).toBe("understand");
  expect(nextStep(DONE)).toBeNull();
});

describe("your texts in the path", () => {
  it("go right after the one you are on, in the order you brought them", () => {
    let stops = [stop(1, { steps: DONE }), stop(2), stop(3)];
    for (const id of ["a", "b"]) stops = inOrder([...stops, stop(nextPlace(stops, currentStop(stops, 0)), { id, own: true })]);
    expect(stops.map((s) => s.id)).toEqual(["1", "2", "a", "b", "3"]);
  });
  it("go last when there is nothing left, and first when there is nothing at all", () => {
    expect(nextPlace([stop(1, { steps: DONE }), stop(2, { steps: DONE })], -1)).toBe(3);
    expect(nextPlace([], -1)).toBe(1);
    expect(nextPlace([stop(7)], 0)).toBeGreaterThan(7);
  });
  it("belong to the level around them, so that no new level is announced", () => {
    expect(inOrder([stop(3, { level: 2 }), stop(2.5, { level: 0, own: true }), stop(1)]).map((s) => s.level)).toEqual([1, 1, 2]);
  });
});
