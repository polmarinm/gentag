import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTENT, problems, readPath, readTexts } from "../../scripts/catalog/format.mts";
import { placeOf, shape } from "../../scripts/catalog/ear.mts";
import { clipsOf, doubtful, likeness, readerName, READERS, timeWords } from "../../scripts/catalog/voices.mts";
import { language } from "@/lib/languages";
import { blockOf } from "@/lib/reading";
import { lettersOf } from "@/lib/words";

const languages = readdirSync(CONTENT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "audio")
  .map((d) => d.name);

describe("catalog", () => {
  it.each(languages)("%s has nothing broken or incomplete", (lang) => {
    expect(problems(readTexts(lang), readPath(lang), !language(lang).noSpaces)).toEqual([]);
  });

  it.each(["ja", "ko"])("%s only asks to read letters already taught", (lang) => {
    // The small ones and the long vowel are learned inside words.
    const taught = new Set(["っ", "ッ", "ー"]);
    /** Korean builds its blocks out of a few pieces: those are the letters. */
    const parts = (word: string) => lettersOf(word).flatMap(blockOf);
    const missing: string[] = [];
    for (const text of readTexts(lang)) {
      const letters = text.sentences.filter((s) => !s.emoji);
      // きゃ is one sound: it is taught whole, and so it is looked for whole.
      letters.forEach((s) => (lang === "ko" ? parts(s.text) : [s.text]).forEach((p) => taught.add(p)));
      if (!letters.length) continue;
      for (const s of text.sentences.filter((x) => x.emoji)) {
        const pieces = lang === "ko" ? parts(s.text) : (s.text.match(/.[ゃゅょャュョ]?/gu) ?? []);
        missing.push(...pieces.filter((p) => !taught.has(p)).map((p) => `${text.slug} ${s.text}: ${p}`));
      }
    }
    expect(missing).toEqual([]);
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

  it("doubts a word that is understood but doesn't sound like the other voices", () => {
    const word = { file: "", by: "", seconds: 0.8 };
    expect(doubtful("Goddag!", { ...word, score: 1, place: 24 })).toBe(true);
    expect(doubtful("Goddag!", { ...word, score: 0.5, place: 1 })).toBe(false);
    expect(doubtful("Goddag!", word)).toBe(true);
    expect(doubtful("Goddag!", { ...word, place: 1 })).toBe(false);
  });

  it("gives what each reader has recorded, and the old recording while there is nothing else", () => {
    const [kore, puck] = READERS.map((r, i) => ({ file: `${i}.mp3`, by: readerName(r), seconds: 1 }));
    const old = { file: "old.mp3", by: "someone else", seconds: 1 };
    const voices = { readers: READERS, clips: { "Hej!": [puck, old, kore], Tak: [old], Farvel: [old, puck] } };
    expect(clipsOf(voices, "Hej!").map((c) => c.file)).toEqual(["0.mp3", "1.mp3"]);
    expect(clipsOf(voices, "Tak").map((c) => c.file)).toEqual(["old.mp3"]);
    expect(clipsOf(voices, "Farvel").map((c) => c.file)).toEqual(["1.mp3"]);
    expect(clipsOf(voices, "Nej")).toEqual([]);
  });

  it("tells one sound from another, however long each one is", () => {
    const tone = (hz: number[], seconds: number) => {
      const n = Math.round(16_000 * seconds);
      return shape(Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz[Math.floor((i / n) * hz.length)] * i) / 16_000)));
    };
    const words = [[300, 900], [900, 300], [2500, 500], [500, 2500], [1500, 200]];
    const voice = words.map((w) => tone(w, 0.5));
    expect(placeOf(tone([300, 900], 0.8), [voice])).toBe(1);
    expect(placeOf(tone([2500, 500], 0.8), [voice])).toBeGreaterThan(1);
  });
});
