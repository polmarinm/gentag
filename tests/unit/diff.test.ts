import { describe, expect, it } from "vitest";
import { accept, accuracyOf, wordDiff } from "@/lib/diff";

describe("telling the listener it was wrong", () => {
  it("a word heard in place of another goes away with it", () => {
    const { tokens, accuracy } = wordDiff("Jeg hedder Sara", "Jeg heder Sara");
    expect(accuracy).toBeLessThan(0.6);
    const i = tokens.findIndex((t) => t.status === "missing");
    const fixed = accept(tokens, i);
    expect(fixed.map((t) => t.word)).toEqual(["Jeg", "hedder", "Sara"]);
    expect(accuracyOf(fixed)).toBe(1);
    // The same if it is the other one that gets tapped.
    expect(accept(tokens, tokens.findIndex((t) => t.status === "extra"))).toEqual(fixed);
  });
  it("only that word: the others stay as they were", () => {
    const { tokens } = wordDiff("en to tre fire", "en ti træ fire fem");
    const fixed = accept(tokens, tokens.findIndex((t) => t.word === "tre"));
    expect(fixed.filter((t) => t.status !== "ok").map((t) => t.word)).toEqual(["to", "ti", "fem"]);
  });
  it("scores the same as the first time", () => {
    for (const said of ["", "en to", "to en tre fire fem"]) {
      const { tokens, accuracy } = wordDiff("en to tre", said);
      expect(accuracyOf(tokens)).toBe(accuracy);
    }
  });
});
