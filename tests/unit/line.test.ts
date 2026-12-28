import { describe, expect, it } from "vitest";
import { answer, cardAt, ended, position, skipped, takenBack, type Line } from "@/lib/line";
import type { QueueCard } from "@/lib/srs";

const card = (id: string, reps = 0) => ({ id, reps }) as QueueCard;
const given = (c: QueueCard, grade: 1 | 3 | 4, reviewId = `${c.id}${c.reps}`) => ({ reviewId, card: c, grade });
const [a, b, c] = ["a", "b", "c"].map((id) => card(id));
const start: Line = { done: [], queue: [a, b, c], at: 0 };

describe("the line of cards", () => {
  it("goes forward one card at a time, until there are no more", () => {
    let l = answer(start, given(a, 3), null);
    expect(cardAt(l)).toEqual({ card: b, grade: null });
    l = answer(answer(l, given(b, 3), null), given(c, 3), null);
    expect(ended(l)).toBe(true);
  });
  it("shows an answered card with its answer when you go back, even after the last one", () => {
    const l = answer(start, given(a, 3), null);
    expect(cardAt({ ...l, at: 0 })).toEqual({ card: a, grade: 3 });
    const all = answer(answer(l, given(b, 4), null), given(c, 1), null);
    expect(position(all)).toBe(2);
    expect(cardAt(all)).toEqual({ card: c, grade: 1 });
    expect(cardAt({ ...all, at: 1 })?.card).toBe(b);
  });
  it("replaces an answer and follows with the next card", () => {
    const l = answer(answer(start, given(a, 3), null), given(b, 3), null);
    const back = { ...l, at: 0 };
    expect(takenBack(back)).toEqual(["a0"]);
    const changed = answer(back, given(a, 1, "new"), card("a", 1));
    expect(changed.done.map((d) => d.reviewId)).toEqual(["new", "b0"]);
    expect(changed.queue.map((x) => x.id)).toEqual(["c", "a"]);
    expect(cardAt(changed)).toEqual({ card: b, grade: 3 });
  });
  it("takes back what was answered later about the same card, the latest first", () => {
    let l = answer(start, given(a, 1), card("a", 1));
    l = answer(answer(l, given(b, 3), null), given(c, 3), null);
    l = answer(l, given(card("a", 1), 3), null);
    const back = { ...l, at: 0 };
    expect(takenBack(back)).toEqual(["a1", "a0"]);
    const changed = answer(back, given(a, 4, "new"), null);
    expect(changed.done.map((d) => d.reviewId)).toEqual(["new", "b0", "c0"]);
    expect(changed.queue).toEqual([]);
    expect(ended(changed)).toBe(false);
  });
  it("leaves a card for the end, unless it is answered or there is nothing else", () => {
    const l = skipped(start)!;
    expect(l.queue.map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(cardAt(l)).toEqual({ card: b, grade: null });
    const one = answer(l, given(b, 3), null);
    expect(skipped({ ...one, at: 0 })).toBeNull();
    expect(skipped(answer(one, given(c, 3), null))).toBeNull();
  });
  it("forgets the return of a card that no longer has to come back", () => {
    const l = answer(start, given(a, 1), card("a", 1));
    expect(l.queue.map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(answer({ ...l, at: 0 }, given(a, 3, "new"), null).queue.map((x) => x.id)).toEqual(["b", "c"]);
  });
});
