import { describe, expect, it } from "vitest";
import { buildStep, hintOf, judgeWriting, orderIsRight, piecesOf, specialLetters, STEPS, tilesOf, type Exercise } from "@/lib/lesson";
import type { Item } from "@/lib/types";
import { readPath, readTexts } from "../../scripts/catalog/format.mts";

/** Always the same luck, so a failure can be repeated. */
function dice(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

const texts = readTexts("da").map((t) => ({
  slug: t.slug,
  sentences: t.sentences.map((s) => ({ content: s.text, translation: s.es ?? s.en, image_path: s.image ?? null, emoji: s.emoji ?? null })),
}));

describe("every Danish text makes good exercises", () => {
  it("finds them all", () => expect(texts.length).toBe(readPath("da").length));

  it.each(STEPS)("%s", (step) => {
    for (const { slug, sentences } of texts)
      for (let seed = 1; seed <= 5; seed++) {
        const list = buildStep(step, sentences, dice(seed));
        expect(list.length, slug).toBeGreaterThanOrEqual(Math.min(4, sentences.length));
        for (const e of list) check(e, sentences, `${slug} #${e.s} ${e.kind}`);
      }
  });
});

function check(e: Exercise, sentences: (typeof texts)[number]["sentences"], where: string) {
  const { content } = sentences[e.s];
  if (e.kind === "choose") {
    expect(e.options.length, where).toBeGreaterThanOrEqual(3);
    expect(e.options, where).toContain(e.s);
    const seen = e.options.map((i) => (e.show === "picture" ? sentences[i].image_path : e.show === "meaning" ? sentences[i].translation : sentences[i].content));
    expect(new Set(seen).size, where).toBe(e.options.length);
    expect(seen.every(Boolean), where).toBe(true);
    // Only one of them can be the answer.
    expect(e.options.filter((i) => sentences[i].translation === sentences[e.s].translation), where).toEqual([e.s]);
  }
  if (e.kind === "order") {
    expect(e.tiles.length, where).toBeGreaterThanOrEqual(2);
    expect(e.tiles.length, where).toBeLessThanOrEqual(7);
    expect([...e.tiles].sort(), where).toEqual([...tilesOf(content)].sort());
    expect(orderIsRight(content, tilesOf(content)), where).toBe(true);
    expect(orderIsRight(content, e.tiles), where).toBe(false);
  }
  if (e.kind === "gap") {
    expect(new Set(e.options.map((o) => o.toLowerCase())).size, where).toBe(3);
    const hidden = content.split(/\s+/).filter(Boolean)[e.at];
    expect(e.options.filter((o) => hidden.includes(o)).length, where).toBeGreaterThanOrEqual(1);
  }
}

describe("writing what you hear", () => {
  it("forgives capitals and full stops, but not letters", () => {
    expect(judgeWriting("Hvor er min kat?", "hvor er min kat")).toBe("right");
    expect(judgeWriting("Hvor er min kat?", "hvor er min hat")).toBe("close");
    expect(judgeWriting("Jeg får øl.", "jeg får ol")).toBe("close");
    expect(judgeWriting("Hvor er min kat?", "hvem har en hund")).toBe("wrong");
    expect(judgeWriting("Hej!", "")).toBe("wrong");
  });

  it("offers the letters a foreign keyboard lacks, and a hint", () => {
    expect(specialLetters([{ content: "Følelser, også på æblet" }])).toEqual(["å", "æ", "ø"].sort((a, b) => a.localeCompare(b)));
    expect(specialLetters([{ content: "猫はどこですか、私の小さな黒い友達" }])).toEqual([]);
    expect(hintOf("Hvor er Åse?")).toBe("H___ e_ Å__?");
  });
});

it("knows which card each word belongs to", () => {
  const card = (target: string) => ({ id: target, target }) as Item;
  const pieces = piecesOf("Hvor er min kat, min kat?", [card("min kat"), card("er"), card("hund")]);
  expect(pieces.map((p) => [p.text, p.item?.id ?? null])).toEqual([
    ["Hvor", null], [" ", null], ["er", "er"], [" ", null], ["min", "min kat"], [" ", "min kat"], ["kat,", "min kat"], [" ", null], ["min", null], [" ", null], ["kat?", null],
  ]);
});
