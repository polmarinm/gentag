import { expect, it } from "vitest";
import { accuracyOf, wordDiff } from "@/lib/diff";

it("says which words are missing and which don't belong", () => {
  const { tokens, accuracy } = wordDiff("Jeg hedder Sara", "Jeg heder Sara");
  expect(tokens).toEqual([
    { word: "Jeg", status: "ok" }, { word: "hedder", status: "missing" }, { word: "heder", status: "extra" }, { word: "Sara", status: "ok" },
  ]);
  expect(accuracy).toBeLessThan(0.6);
  for (const written of ["", "en to", "to en tre fire fem"]) {
    const d = wordDiff("en to tre", written);
    expect(accuracyOf(d.tokens)).toBe(d.accuracy);
  }
});
