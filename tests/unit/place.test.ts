import { describe, expect, it } from "vitest";
import { leftOf } from "@/lib/place";

describe("where you were in a story", () => {
  it("keeps the sentences left for the end", () => {
    expect(leftOf("[2,3,0]", 4)).toEqual([2, 3, 0]);
  });
  it("still understands how it was kept before: how many were done", () => {
    expect(leftOf("2", 4)).toEqual([2, 3]);
    expect(leftOf("9", 4)).toEqual([0, 1, 2, 3]);
  });
  it.each([null, "", "[]", "[1,1]", "[7]", "[\"a\"]", "{}", "nonsense"])("starts from the beginning with %s", (saved) => {
    expect(leftOf(saved, 3)).toEqual([0, 1, 2]);
  });
});
