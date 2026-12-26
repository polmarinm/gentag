import { describe, expect, it } from "vitest";
import { nextTake, takesOf } from "@/lib/voices";

const two = (name: string) => ({ audio_path: `${name}/1`, audio_path_2: `${name}/2` });

describe("two voices", () => {
  it("offers both, or only the one you chose", () => {
    const paths = (x: Parameters<typeof takesOf>[0], c: Parameters<typeof takesOf>[1]) => takesOf(x, c).map((t) => t.path);
    expect(paths(two("a"), "both")).toEqual(["a/1", "a/2"]);
    expect(paths(two("a"), "second")).toEqual(["a/2"]);
    // With one voice, that is the one you hear whatever you chose.
    expect(paths({ audio_path: "a/1", audio_path_2: null }, "second")).toEqual(["a/1"]);
    expect(paths({ audio_path: null, audio_path_2: null }, "both")).toEqual([]);
  });
  it("each has its own word timings", () => {
    const words = [{ t: "Hej", s: 0, e: 1 }];
    expect(takesOf({ ...two("a"), words, words_2: null }, "both").map((t) => t.words)).toEqual([words, null]);
  });
  it("says it again with the other voice, and slowly with the same one", () => {
    const takes = takesOf(two("b"), "both");
    const [first, again, slowly, more] = [nextTake(takes), nextTake(takes), nextTake(takes, true), nextTake(takes)];
    expect(again).not.toBe(first);
    expect(slowly).toBe(again);
    expect(more).toBe(first);
  });
  it("one thing after another is said by one voice after the other", () => {
    const said = ["c", "d", "e"].map((n) => nextTake(takesOf(two(n), "both"))!.path.slice(-1));
    expect(said[1]).not.toBe(said[0]);
    expect(said[2]).toBe(said[0]);
  });
});
