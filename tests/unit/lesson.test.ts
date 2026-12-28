import { describe, expect, it } from "vitest";
import { buildStep, hintOf, judgeWriting, orderIsRight, piecesOf, STEPS, tilesOf, type Exercise } from "@/lib/lesson";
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
        const list = buildStep(step, sentences, "da", dice(seed));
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
    expect([...e.tiles].sort(), where).toEqual([...tilesOf({ content }, "da")].sort());
    expect(orderIsRight({ content }, tilesOf({ content }, "da"), "da"), where).toBe(true);
    expect(orderIsRight({ content }, e.tiles, "da"), where).toBe(false);
  }
  if (e.kind === "gap") {
    expect(new Set(e.options.map((o) => o.toLowerCase())).size, where).toBe(3);
    const hidden = content.split(/\s+/).filter(Boolean)[e.at];
    expect(e.options.filter((o) => hidden.includes(o)).length, where).toBeGreaterThanOrEqual(1);
  }
}

describe("writing what you hear", () => {
  it("forgives capitals and full stops, but not letters", () => {
    expect(judgeWriting("Hvor er min kat?", "hvor er min kat", "da")).toBe("right");
    expect(judgeWriting("Hvor er min kat?", "hvor er min hat", "da")).toBe("close");
    expect(judgeWriting("Jeg får øl.", "jeg får ol", "da")).toBe("close");
    expect(judgeWriting("Hvor er min kat?", "hvem har en hund", "da")).toBe("wrong");
    expect(judgeWriting("Hej!", "", "da")).toBe("wrong");
  });

  it("offers a hint", () => {
    expect(hintOf("Hvor er Åse?")).toBe("H___ e_ Å__?");
  });
});

it("knows which card each word belongs to", () => {
  const card = (target: string) => ({ id: target, target }) as Item;
  const pieces = piecesOf({ content: "Hvor er min kat, min kat?", reading: null }, [card("min kat"), card("er"), card("hund")], "da");
  expect(pieces.map((p) => [p.text, p.item?.id ?? null])).toEqual([
    ["Hvor", null], [" ", null], ["er", "er"], [" ", null], ["min", "min kat"], [" ", "min kat"], ["kat,", "min kat"], [" ", null], ["min", null], [" ", null], ["kat?", null],
  ]);
});

describe("a clip that is not translated yet", () => {
  const lines = ["Jeg er 42 år gammel.", "Hvad hedder du?", "Tak.", "Jeg kan ikke lide gåture.", "Det ved jeg ikke."]
    .map((content, i) => ({ content, translation: null as string | null, image_path: `${i}.jpg`, emoji: null, start_s: i }));

  it.each(STEPS)("%s asks nothing that needs the translation", (step) => {
    for (let seed = 1; seed <= 20; seed++)
      for (const e of buildStep(step, lines, "da", dice(seed)))
        if (e.kind === "choose") {
          expect(e).toMatchObject({ ask: "sound", show: "sentence" });
          expect(e.options.length).toBe(3);
        }
  });

  it("uses the translations there are when only some are missing", () => {
    const some = lines.map((x, i) => ({ ...x, translation: i ? `t${i}` : null }));
    for (const e of buildStep("understand", some, "da", dice(3)))
      if (e.kind === "choose") expect(e.show).toBe(e.s ? "meaning" : "sentence");
  });
});
