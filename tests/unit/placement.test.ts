import { describe, expect, it } from "vitest";
import { answered, nextQuestion, pathStart, startAt, type Outcome } from "@/lib/placement";

/** Someone who understands everything up to a level. */
function sit(knows: number, from: number) {
  let out: Outcome = { done: false, progress: startAt(from) };
  let asked = 0;
  while (!out.done) {
    out = answered(out.progress, out.progress.level <= knows);
    if (++asked > 40) throw new Error("It never ends");
  }
  return { level: out.level, asked };
}

describe("placement test", () => {
  it("finds the first level you don't understand, wherever it starts", () => {
    for (const from of [1, 2, 3])
      for (const knows of [0, 1, 2, 3, 4]) expect(sit(knows, from).level, `knows ${knows}, from ${from}`).toBe(knows + 1);
    expect(sit(5, 3).level).toBe(5);
  });
  it("is short", () => {
    for (const from of [1, 2, 3]) for (const knows of [0, 1, 2, 3, 4, 5]) expect(sit(knows, from).asked).toBeLessThanOrEqual(15);
  });
  it("one slip doesn't decide anything", () => {
    let p = startAt(1);
    for (const right of [true, false, true]) {
      const o = answered(p, right);
      expect(o.done).toBe(false);
      if (!o.done) p = o.progress;
    }
    expect(p.level).toBe(1);
    expect(answered(p, true)).toMatchObject({ done: false, progress: { level: 2, right: 0, wrong: 0 } });
  });
  it("asks each sentence once, with four different meanings", () => {
    const all = Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, content: `En lang sætning ${i}`, meaning: `Meaning ${i}` }));
    const used = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const q = nextQuestion(all, used)!;
      expect(used.has(q.sentence.id)).toBe(false);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options).toContain(q.sentence.meaning);
      used.add(q.sentence.id);
    }
    expect(nextQuestion(all, used)).toBeNull();
    expect(nextQuestion(all.slice(0, 3), new Set())).toBeNull();
  });
  it("a name doesn't give the answer away", () => {
    const all = [
      ...["Hun ser Mia nu.", "Han leder efter Mia.", "Her er Mia igen.", "Nu sover lille Mia."].map((content, i) => ({ id: `m${i}`, content, meaning: `Todo sobre Mia ${i}` })),
      ...Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, content: `En lang sætning ${i}`, meaning: `Una frase larga ${i}` })),
    ];
    const q = nextQuestion(all, new Set(all.slice(4).map((c) => c.id)))!;
    expect(q.options.every((o) => o.includes("Mia"))).toBe(true);
  });
  it("the path starts at the first text of the level", () => {
    const stops = [1, 1, 2, 2, 4].map((level, i) => ({ level, position: i + 1 }));
    expect([0, 1, 2, 3, 4, 5].map((l) => pathStart(stops, l))).toEqual([0, 0, 3, 5, 5, 5]);
    expect(pathStart([], 3)).toBe(0);
  });
});
