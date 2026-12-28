import { describe, expect, it } from "vitest";
import { firstPiece, MAX_CLIP_S, moveEnd } from "@/lib/cut";

describe("choosing a piece", () => {
  it("all of it to begin with, or the first minute if it is too long", () => {
    expect(firstPiece(42)).toEqual({ from: 0, to: 42 });
    expect(firstPiece(3600)).toEqual({ from: 0, to: 60 });
  });
  it("the ends stay inside and never cross", () => {
    expect(moveEnd({ from: 2, to: 8 }, "from", -3, 10)).toEqual({ from: 0, to: 8 });
    expect(moveEnd({ from: 2, to: 8 }, "to", 30, 10)).toEqual({ from: 2, to: 10 });
    const crossed = moveEnd({ from: 2, to: 8 }, "from", 9.8, 10);
    expect(crossed.to - crossed.from).toBeCloseTo(1);
    expect(crossed.to).toBeLessThanOrEqual(10);
    const back = moveEnd({ from: 2, to: 8 }, "to", 0, 10);
    expect(back).toEqual({ from: 0, to: 1 });
  });
  it("one end pulls the other along when the piece would be too long", () => {
    expect(moveEnd({ from: 0, to: 60 }, "to", 300, 3600)).toEqual({ from: 300 - MAX_CLIP_S, to: 300 });
    expect(moveEnd({ from: 200, to: 260 }, "from", 20, 3600)).toEqual({ from: 20, to: 20 + MAX_CLIP_S });
  });
});
