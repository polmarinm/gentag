import { describe, expect, it } from "vitest";
import { buildStep } from "@/lib/lesson";
import { easiest, lessonsIn, wordSet } from "@/lib/split";

const of = (...contents: string[]) => contents.map((content, i) => ({ id: `${i}`, content, lesson: null as number | null }));

it("lessons have four to six sentences, except when there aren't enough", () => {
  for (let n = 1; n <= 200; n++) {
    let left = n;
    const sizes: number[] = [];
    while (left) {
      const size = Math.ceil(left / lessonsIn(left));
      sizes.push(size);
      left -= size;
    }
    expect(sizes.length, `${n}`).toBe(lessonsIn(n));
    expect(Math.max(...sizes), `${n}`).toBeLessThanOrEqual(6);
    // Seven are four and three.
    if (n > 7) expect(Math.min(...sizes), `${n}`).toBeGreaterThanOrEqual(4);
  }
});

describe("the sentences of the next lesson", () => {
  it("are the ones with the fewest words you haven't met, whatever their place", () => {
    const text = of("Regeringen forhandler aftalen.", "Jeg er her.", "Hvad hedder du?", "Krisen forværres.", "Du er her.", "Hedder du Mia?", "Ministeren undskylder.", "Er du her?");
    expect(easiest(text, wordSet("Jeg er her. Hvad hedder du?", "da"), "da").sort()).toEqual(["1", "2", "4", "7"]);
  });
  it("share their new words, instead of being short and nothing else", () => {
    const text = of("Hun løber.", "Kan du se den store bil?", "Regnen falder.", "Den store bil.", "Ulven tuder langt væk i natten nu.", "Kan du se?", "Hunden sover under bordet.", "Kan du se den store?");
    expect(easiest(text, new Set(), "da").sort()).toEqual(["1", "3", "5", "7"]);
  });
  it("are the shortest when there is nothing to choose between", () => {
    const text = of("Aaaaaaaa.", "Bb.", "Cccccc.", "Dd.", "Eeeeeeee.", "Ff.", "Gg.");
    expect(easiest(text, new Set(), "da").sort()).toEqual(["1", "3", "5", "6"]);
  });
  it("are chosen quickly in a text of hundreds", () => {
    const text = of(...Array.from({ length: 500 }, (_, i) => Array.from({ length: 9 }, (_, j) => `ord${(i * 7 + j * 13) % 400}`).join(" ")));
    const start = performance.now();
    expect(easiest(text, new Set(), "da").length).toBeGreaterThanOrEqual(4);
    expect(performance.now() - start).toBeLessThan(1000);
  });
  it("are only the ones without a lesson", () => {
    const text = of("A.", "B.", "C.").map((s, i) => ({ ...s, lesson: i === 1 ? null : 1 }));
    expect(easiest(text, new Set(), "da")).toEqual(["1"]);
    expect(easiest([], new Set(), "da")).toEqual([]);
  });
});

it("a lesson asks only for its sentences, among all those of the text", () => {
  const text = Array.from({ length: 10 }, (_, i) => ({ content: `Det her er nummer ${i}.`, translation: `Este es el ${i}.`, image_path: null, emoji: null }));
  for (const step of ["listen", "understand", "build", "produce", "recite"] as const)
    expect(buildStep(step, text, "da", Math.random, [7, 2, 8]).map((e) => e.s).sort(), step).toEqual([2, 7, 8]);
  // Even a lesson of a single sentence has something to choose from.
  expect(buildStep("understand", text, "da", Math.random, [4])).toMatchObject([{ kind: "choose", options: { length: 3 } }]);
});
