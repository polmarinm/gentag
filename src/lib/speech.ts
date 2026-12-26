/**
 * Gets a recording ready to keep: without silence at the ends, as loud as the
 * others, and small. The voices of Google come as bare samples, ten times
 * bigger than they need to be.
 */
import { adts, rateIndex } from "./aac";
import { oggOpus } from "./ogg";

export const SPEECH_RATE = 24_000;
/** How loud speech should be, and the ceiling, in decibels. */
const LOUDNESS = -18;
const CEILING = -1.5;
const SILENCE = 0.003;
const LEAD_S = 0.06;
const TAIL_S = 0.2;
const HOP = 480;

export function fromPcm(bytes: ArrayBuffer): Float32Array<ArrayBuffer> {
  const v = new DataView(bytes);
  return Float32Array.from({ length: Math.floor(bytes.byteLength / 2) }, (_, i) => v.getInt16(2 * i, true) / 0x8000);
}

const loudnessOf = (x: Float32Array) => Math.sqrt(x.reduce((n, v) => n + v * v, 0) / Math.max(1, x.length));

export function tidy(x: Float32Array<ArrayBuffer>, rate = SPEECH_RATE): Float32Array<ArrayBuffer> {
  const levels = Array.from({ length: Math.floor(x.length / HOP) }, (_, i) => loudnessOf(x.subarray(i * HOP, (i + 1) * HOP)));
  const first = levels.findIndex((l) => l > SILENCE);
  if (first < 0) return x;
  const last = levels.findLastIndex((l) => l > SILENCE);
  const cut = x.slice(Math.max(0, first * HOP - LEAD_S * rate), Math.min(x.length, (last + 1) * HOP + TAIL_S * rate));
  // Pauses don't count: only what is really being said.
  const max = Math.max(...levels);
  const voiced = levels.filter((l) => l > max / 10);
  const mean = Math.sqrt(voiced.reduce((n, l) => n + l * l, 0) / voiced.length);
  const peak = cut.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
  const gain = Math.min(10 ** (LOUDNESS / 20) / mean, 10 ** (CEILING / 20) / peak);
  return cut.map((v) => v * gain);
}

async function encode(x: Float32Array<ArrayBuffer>, config: AudioEncoderConfig) {
  if (typeof AudioEncoder === "undefined" || !(await AudioEncoder.isConfigSupported(config)).supported) return null;
  const frames: Uint8Array[] = [];
  let about: Uint8Array | null = null;
  let failed = false;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const said = meta?.decoderConfig?.description;
      if (said) about = ArrayBuffer.isView(said) ? new Uint8Array(said.buffer, said.byteOffset, said.byteLength) : new Uint8Array(said);
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      frames.push(bytes);
    },
    error: () => (failed = true),
  });
  encoder.configure(config);
  const data = new AudioData({ format: "f32-planar", sampleRate: config.sampleRate, numberOfFrames: x.length, numberOfChannels: 1, timestamp: 0, data: x });
  encoder.encode(data);
  await encoder.flush();
  encoder.close();
  data.close();
  return failed || !frames.length ? null : { frames, about: about as Uint8Array | null };
}

/** AAC where the browser can make it, or else Opus; a WAV, five times bigger, where it can do neither. */
export async function compress(x: Float32Array<ArrayBuffer>, rate = SPEECH_RATE): Promise<{ blob: Blob; ext: string }> {
  const common = { sampleRate: rate, numberOfChannels: 1 };
  try {
    const aac = await encode(x, { ...common, codec: "mp4a.40.2", bitrate: 48_000 });
    if (aac) return { blob: new Blob([adts(aac.frames, { profile: 2, rate: rateIndex(rate), channels: 1 })], { type: "audio/aac" }), ext: "aac" };
    const opus = await encode(x, { ...common, codec: "opus", bitrate: 32_000 });
    if (opus?.about) return { blob: new Blob(oggOpus(opus.about, opus.frames, Math.round((x.length * 48_000) / rate)), { type: "audio/ogg" }), ext: "ogg" };
  } catch {
    // It said it could and it couldn't.
  }
  return { blob: encodeWav(x, rate), ext: "wav" };
}

export function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (const s of samples) {
    const v = Math.max(-1, Math.min(1, s));
    view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
    o += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}
