import { expect, it, vi } from "vitest";
import type { Stop } from "@/lib/path";
import type { Queue, QueueCard } from "@/lib/srs";

vi.mock("@/lib/supabase", () => ({ supabase: {}, must: (r: { data: unknown }) => r.data }));
vi.mock("@/lib/sync", () => ({ outbox: () => ({ pending: () => [] }) }));
const { whatNext } = await import("@/lib/session");

const stops = [{ id: "a", position: 1, progress: { whole: { listen: true }, lessons: [] } }] as unknown as Stop[];
const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `${i}` })) as QueueCard[];
const queue = (due: number, fresh = 0, more = 0): Queue => ({ due: cards(due), fresh: cards(fresh), more: cards(more) });

it("words first, a handful, and then the path", () => {
  expect(whatNext(stops, queue(20, 5), 0)).toMatchObject({ kind: "review", cards: { length: 12 } });
  expect(whatNext(stops, queue(20), 0, { after: "review" })).toMatchObject({ kind: "step", step: "understand" });
  expect(whatNext(stops, queue(0), 0)).toMatchObject({ kind: "step", step: "understand" });
});

it("with the path finished there are still words, and then nothing", () => {
  expect(whatNext([], queue(3), 0, { after: "review" })).toMatchObject({ kind: "review" });
  expect(whatNext([], queue(0), 0)).toBeNull();
  expect(whatNext(stops, queue(0), 0, { only: "review" })).toBeNull();
});

it("the new ones of the day are a warning, not a wall: whoever asks for more gets them, and nobody else", () => {
  expect(whatNext(stops, queue(0, 0, 10), 0, { only: "review" })).toMatchObject({ kind: "review", cards: { length: 10 } });
  expect(whatNext(stops, queue(0, 2, 10), 0, { only: "review" })).toMatchObject({ kind: "review", cards: { length: 2 } });
  expect(whatNext(stops, queue(0, 0, 10), 0)).toMatchObject({ kind: "step" });
  expect(whatNext([], queue(0, 0, 10), 0)).toBeNull();
});
