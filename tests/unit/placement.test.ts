import { describe, expect, it } from "vitest";
import { answered, nextQuestion, rungAt, rungsOf, startAt, type Outcome } from "@/lib/placement";
import { readPath, readTexts } from "../../scripts/catalog/format.mts";

const LAST = 6;

/** Someone who understands everything before a stretch of the path. */
function sit(knows: number, from: number) {
  let out: Outcome = { done: false, progress: startAt(from) };
  let asked = 0;
  while (!out.done) {
    out = answered(out.progress, out.progress.at < knows, LAST);
    if (++asked > 40) throw new Error("It never ends");
  }
  return { at: out.at, asked };
}

describe("placement test", () => {
  it("finds the first stretch you don't understand, wherever it starts", () => {
    for (const from of [0, 3, 4])
      for (let knows = 0; knows <= LAST; knows++) expect(sit(knows, from).at, `knows ${knows}, from ${from}`).toBe(knows);
    expect(sit(LAST + 1, 4).at).toBe(LAST);
  });
  it("is short", () => {
    for (const from of [0, 3, 4]) for (let knows = 0; knows <= LAST; knows++) expect(sit(knows, from).asked).toBeLessThanOrEqual(21);
  });
  it("one slip doesn't decide anything", () => {
    let p = startAt(0);
    for (const right of [true, false, true]) {
      const o = answered(p, right, LAST);
      expect(o.done).toBe(false);
      if (!o.done) p = o.progress;
    }
    expect(p.at).toBe(0);
    expect(answered(p, true, LAST)).toMatchObject({ done: false, progress: { at: 1, right: 0, wrong: 0 } });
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
  it("the basics are asked about in parts, and each stretch starts at its first text", () => {
    const texts = new Map(readTexts("da").map((t) => [t.slug, t]));
    const stops = readPath("da").map((slug, i) => ({ id: slug, position: i + 1, level: texts.get(slug)!.level, part: texts.get(slug)!.kind === "story" ? "stories" as const : "basics" as const }));
    const rungs = rungsOf(stops);
    expect(rungs.map((r) => r.level)).toEqual([1, 1, 1, 2, 3, 4, 5]);
    expect(rungs.flatMap((r) => r.texts)).toEqual(stops.map((s) => s.id));
    expect(rungs[0].start).toBe(0);
    for (const r of rungs.slice(1)) expect(r.start).toBe(stops.find((s) => s.id === r.texts[0])!.position);
    expect([1, 2, 3].map((l) => rungAt(rungs, l))).toEqual([0, 3, 4]);
  });
  it("a path of letters only, or none, is no trouble", () => {
    const letters = [1, 1, 2].map((level, i) => ({ id: `${i}`, level, position: i + 1, part: "basics" as const }));
    expect(rungsOf(letters)).toEqual([{ level: 1, start: 0, texts: ["0", "1", "2"] }]);
    expect(rungAt(rungsOf(letters), 3)).toBe(0);
    expect(rungsOf([])).toEqual([]);
  });
});
