/**
 * Compares how two voices say the same thing. A transcriber says whether a word
 * is understood, not whether it is well pronounced: it wrote "Goddag" for a
 * "goddag" no Dane would say. But independent voices rarely make the same
 * mistake, so a clip that sounds less like "goddag" in the other voices than
 * thirty other words do is a clip to record again.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { CACHE } from "./format.mts";

const RATE = 16_000;
const FRAME = 400;
const HOP = 160;
const FFT = 512;
const BANDS = 26;
const COEFFICIENTS = 13;

/** A sound as rows of 26 numbers, one every 10 ms: its colour and how it changes. */
export type Shape = Float32Array[];

export function samples(audio: Buffer | string, rate = RATE): Float32Array {
  const file = typeof audio === "string";
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file ? audio : "pipe:0", "-ac", "1", "-ar", String(rate), "-f", "f32le", "pipe:1"], {
    ...(!file && { input: audio }), maxBuffer: 1 << 28,
  });
  if (r.error || r.status !== 0) throw new Error(`ffmpeg: ${r.error?.message ?? r.stderr}`);
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~3)));
}

/** How loud each hundredth of a second is. */
export function levels(x: Float32Array): number[] {
  const out: number[] = [];
  for (let i = 0; i + 2 * HOP <= x.length; i += HOP) {
    let sum = 0;
    for (let j = i; j < i + 2 * HOP; j++) sum += x[j] * x[j];
    out.push(Math.sqrt(sum / (2 * HOP)));
  }
  return out;
}

const window = Float64Array.from({ length: FRAME }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
const mel = (f: number) => 2595 * Math.log10(1 + f / 700);
const edges = Array.from({ length: BANDS + 2 }, (_, i) => {
  const m = mel(80) + ((mel(7000) - mel(80)) * i) / (BANDS + 1);
  return Math.floor(((FFT + 1) * 700 * (10 ** (m / 2595) - 1)) / RATE);
});

const cosines = Array.from({ length: COEFFICIENTS }, (_, c) => Float64Array.from({ length: BANDS }, (_, b) => Math.cos((Math.PI * c * (b + 0.5)) / BANDS)));
const turns = Array.from({ length: FFT / 2 }, (_, k) => [Math.cos((2 * Math.PI * k) / FFT), -Math.sin((2 * Math.PI * k) / FFT)]);

/** Energy of each frequency (in place, radix 2). */
function spectrum(re: Float64Array): Float64Array {
  const im = new Float64Array(FFT);
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let size = 2; size <= FFT; size <<= 1)
    for (let at = 0; at < FFT; at += size)
      for (let k = 0; k < size / 2; k++) {
        const [c, s] = turns[(k * FFT) / size];
        const [a, b] = [at + k, at + k + size / 2];
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        [re[b], im[b]] = [re[a] - x, im[a] - y];
        re[a] += x;
        im[a] += y;
      }
  return re.map((x, i) => x * x + im[i] * im[i]);
}

/** Without the silence around it, and without what makes one voice different from another. */
export function shape(x: Float32Array): Shape {
  const loud = levels(x);
  const floor = Math.max(...loud) * 0.04;
  const sound = x.subarray(loud.findIndex((l) => l > floor) * HOP, (loud.findLastIndex((l) => l > floor) + 2) * HOP);
  const rows: Float32Array[] = [];
  for (let at = 0; at + FRAME <= sound.length; at += HOP) {
    const frame = new Float64Array(FFT);
    for (let i = 0; i < FRAME; i++) frame[i] = (sound[at + i] - 0.97 * (sound[at + i - 1] ?? 0)) * window[i];
    const power = spectrum(frame);
    const bands = Array.from({ length: BANDS }, (_, b) => {
      const [from, top, to] = [edges[b], edges[b + 1], edges[b + 2]];
      let sum = 0;
      for (let i = from; i < top; i++) sum += (power[i] * (i - from)) / (top - from);
      for (let i = top; i < to; i++) sum += (power[i] * (to - i)) / (to - top);
      return Math.log(sum + 1e-8);
    });
    const row = new Float32Array(2 * COEFFICIENTS);
    for (let c = 0; c < COEFFICIENTS; c++)
      for (let b = 0; b < BANDS; b++) row[c] += bands[b] * cosines[c][b];
    rows.push(row);
  }
  for (let c = 0; c < COEFFICIENTS; c++) {
    const mean = rows.reduce((n, r) => n + r[c], 0) / rows.length;
    const spread = Math.sqrt(rows.reduce((n, r) => n + (r[c] - mean) ** 2, 0) / rows.length) + 1e-6;
    for (const r of rows) r[c] = (r[c] - mean) / spread;
    rows.forEach((r, i) => (r[COEFFICIENTS + c] = (rows[i + 1] ?? r)[c] - (rows[i - 1] ?? r)[c]));
  }
  return rows;
}

/** How different two sounds are, however slowly each one is said. */
export function distance(a: Shape, b: Shape): number {
  let before = new Float64Array(b.length + 1).fill(Infinity);
  before[0] = 0;
  for (const x of a) {
    const now = new Float64Array(b.length + 1).fill(Infinity);
    for (let j = 0; j < b.length; j++) {
      const y = b[j];
      let sum = 0;
      for (let k = 0; k < x.length; k++) sum += (x[k] - y[k]) ** 2;
      now[j + 1] = Math.sqrt(sum) + Math.min(before[j], before[j + 1], now[j]);
    }
    before = now;
  }
  return before[b.length] / (a.length + b.length);
}

/**
 * The place of a clip among the others: 1 when, in the other voices, nothing
 * sounds more like it than the same text. `others` has, for each voice, that
 * text first and then the ones to tell it from, in the same order in all.
 */
export function placeOf(clip: Shape, others: Shape[][]): number {
  const scores = others.map((voice) => {
    const d = voice.map((s) => distance(clip, s));
    const mean = d.reduce((a, b) => a + b, 0) / d.length;
    const spread = Math.sqrt(d.reduce((n, x) => n + (x - mean) ** 2, 0) / d.length) || 1;
    return d.map((x) => (x - mean) / spread);
  });
  const total = scores[0].map((_, i) => scores.reduce((n, s) => n + s[i], 0));
  return 1 + total.filter((x) => x < total[0]).length;
}

/** The voice a Mac has for a language, not the toy ones with a surname in brackets. It isn't pretty, but it knows how to pronounce, and it is free. */
export function macVoice(lang: string): string | null {
  const r = spawnSync("say", ["-v", "?"], { encoding: "utf8" });
  return r.stdout?.split("\n").find((l) => new RegExp(`^\\S+\\s+${lang}_[A-Z]{2}\\s`).test(l))?.split(/\s+/)[0] ?? null;
}

export function macSays(lang: string, voice: string, text: string): string {
  const dir = join(CACHE, "mac", lang);
  const file = join(dir, `${createHash("sha1").update(`${voice} ${text}`).digest("hex").slice(0, 16)}.aiff`);
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  spawnSync("say", ["-v", voice, "-o", file, text]);
  return file;
}
