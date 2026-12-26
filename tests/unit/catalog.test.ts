import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTENT, problems, readPath, readTexts } from "../../scripts/catalog/format.mts";
import { doubtful, likeness, timeWords } from "../../scripts/catalog/voices.mts";
import { language } from "@/lib/languages";

const languages = readdirSync(CONTENT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "audio")
  .map((d) => d.name);

describe("catalog", () => {
  it.each(languages)("%s has nothing broken or incomplete", (lang) => {
    expect(problems(readTexts(lang), readPath(lang), !language(lang).noSpaces)).toEqual([]);
  });

  it("the check notices what a learner would suffer", () => {
    const [text] = readTexts("da");
    const broken = structuredClone(text);
    broken.sentences[0].es = " ";
    broken.items[0].text = "xyz";
    broken.items[1].text = broken.items[2].text.slice(0, 2);
    const found = problems([broken], [text.slug, "ghost"]).join("\n");
    expect(found).toMatch(/ghost doesn't exist/);
    expect(found).toMatch(/sentence 0 without translation/);
    expect(found).toMatch(/"xyz" is not in sentence/);
    expect(found).toMatch(/cuts a word|is not in sentence \d/);
  });
});

describe("voices", () => {
  it("compares what was heard with what was written", () => {
    expect(likeness("Klokken er ti.", "klokken er 10", "da")).toBe(1);
    expect(likeness("Hvor er min kat?", "Hvor er min kat", "da")).toBe(1);
    expect(likeness("Hvor er min kat?", "Tak for at se med", "da")).toBeLessThan(0.5);
    expect(likeness("Hej!", "", "da")).toBe(0);
  });

  it("gives each word on the screen its moment, or none at all", () => {
    const hej = [{ word: "Hej", start: 0, end: 0.301 }, { word: "Mia.", start: 0.35, end: 0.9 }];
    expect(timeWords("Hej – Mia.", hej, "da")).toEqual([{ t: "Hej", s: 0, e: 0.3 }, { t: "–", s: 0.3, e: 0.3 }, { t: "Mia.", s: 0.35, e: 0.9 }]);
    const soup = [{ word: " kyllinge", start: 1, end: 1.8 }, { word: "suppe", start: 1.8, end: 2.2 }, { word: "10", start: 2.2, end: 2.5 }];
    expect(timeWords("Kyllingesuppe ti", soup, "da")).toEqual([{ t: "Kyllingesuppe", s: 1, e: 2.2 }, { t: "ti", s: 2.2, e: 2.5 }]);
    expect(timeWords("Hej", [], "da")).toBeUndefined();
    expect(timeWords("Hej lille søde fine Mia.", hej, "da")).toBeUndefined();
  });

  it("doubts what is misheard or lasts too long", () => {
    const clip = { file: "", by: "", seconds: 1.2, score: 1 };
    expect(doubtful("Hvor er min kat?", clip)).toBe(false);
    expect(doubtful("Hvor er min kat?", { ...clip, score: 0.4 })).toBe(true);
    expect(doubtful("Hej!", { ...clip, seconds: 9 })).toBe(true);
  });
});
