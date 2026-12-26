import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adts, soundOf } from "@/lib/aac";
import { fromPcm, tidy } from "@/lib/speech";

const bytes = (file: string) => {
  const b = readFileSync(new URL(`../fixtures/${file}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

/** Walks the headers, as a player would. */
function frames(x: Uint8Array) {
  const out: { rate: number; channels: number; size: number }[] = [];
  for (let at = 0; at < x.length; ) {
    expect([x[at], x[at + 1] & 0xf0]).toEqual([0xff, 0xf0]);
    const size = ((x[at + 3] & 3) << 11) | (x[at + 4] << 3) | (x[at + 5] >> 5);
    out.push({ rate: (x[at + 2] >> 2) & 15, channels: ((x[at + 2] & 1) << 2) | (x[at + 3] >> 6), size });
    at += size;
  }
  return out;
}

describe("the sound of a video", () => {
  it("comes out of an iPhone .mov whole", () => {
    const sound = soundOf(bytes("second.mov"))!;
    const all = frames(sound);
    expect(all).toHaveLength(45);
    expect(all.every((f) => f.rate === 4 && f.channels === 1)).toBe(true);
  });
  it("is null when there is nothing to take out", () => {
    expect(soundOf(new ArrayBuffer(0))).toBeNull();
    expect(soundOf(new TextEncoder().encode("this is not a video at all").buffer as ArrayBuffer)).toBeNull();
    // Cut short half-way through a download.
    expect(soundOf(bytes("second.mov").slice(0, 3000))).toBeNull();
  });
  it("wraps frames so that they can be read back", () => {
    const x = adts([new Uint8Array(10), new Uint8Array(300)], { profile: 2, rate: 6, channels: 1 });
    expect(frames(x)).toEqual([{ rate: 6, channels: 1, size: 17 }, { rate: 6, channels: 1, size: 307 }]);
  });
});

describe("tidying a recording", () => {
  const tone = (seconds: number, loud: number) => Float32Array.from({ length: seconds * 24000 }, (_, i) => loud * Math.sin(i / 9));
  it("cuts the silence at the ends, and leaves a little air", () => {
    const x = new Float32Array(24000 * 3);
    x.set(tone(1, 0.1), 24000);
    const out = tidy(x);
    expect(out.length / 24000).toBeGreaterThan(1.2);
    expect(out.length / 24000).toBeLessThan(1.35);
  });
  it("two voices end up equally loud, without going over the top", () => {
    const loud = (x: Float32Array) => Math.max(...x);
    expect(loud(tidy(tone(1, 0.05)))).toBeCloseTo(loud(tidy(tone(1, 0.6))), 1);
    expect(loud(tidy(tone(1, 0.05)))).toBeLessThan(0.85);
  });
  it("leaves pure silence alone", () => {
    expect(tidy(new Float32Array(4800))).toHaveLength(4800);
  });
  it("reads bare samples", () => {
    expect([...fromPcm(new Int16Array([0, 16384, -32768]).buffer)]).toEqual([0, 0.5, -1]);
  });
});
