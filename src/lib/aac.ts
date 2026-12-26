/**
 * AAC sound, the one every phone plays: wrapping it so that it can be played on
 * its own, and taking it out of a video without decoding the pictures. An
 * iPhone films in .mov, and its own browser can't read the sound of one.
 */
export type AacShape = { profile: number; rate: number; channels: number };

/** The rates of the format, by index. */
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
export const rateIndex = (hz: number) => RATES.indexOf(hz);

/** Each frame with a header that says what it is and how long. */
export function adts(frames: Uint8Array[], { profile, rate, channels }: AacShape): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(frames.reduce((n, f) => n + f.length + 7, 0));
  let at = 0;
  for (const f of frames) {
    const size = f.length + 7;
    out.set([0xff, 0xf1, ((profile - 1) << 6) | (rate << 2) | (channels >> 2), ((channels & 3) << 6) | (size >> 11), (size >> 3) & 0xff, ((size & 7) << 5) | 0x1f, 0xfc], at);
    out.set(f, at + 7);
    at += size;
  }
  return out;
}

type Box = { type: string; start: number; end: number };

function boxes(v: DataView, start: number, end: number): Box[] {
  const out: Box[] = [];
  for (let at = start; at + 8 <= end; ) {
    let size = v.getUint32(at);
    const type = String.fromCharCode(v.getUint8(at + 4), v.getUint8(at + 5), v.getUint8(at + 6), v.getUint8(at + 7));
    let head = 8;
    if (size === 1) {
      size = Number(v.getBigUint64(at + 8));
      head = 16;
    } else if (size === 0) size = end - at;
    if (size < head) break;
    out.push({ type, start: at + head, end: Math.min(end, at + size) });
    at += size;
  }
  return out;
}

/** The box at the end of a way like "mdia/minf/stbl". */
function inside(v: DataView, box: Box, way: string): Box | undefined {
  return way.split("/").reduce<Box | undefined>((b, type) => b && boxes(v, b.start, b.end).find((x) => x.type === type), box);
}

/** What the decoder needs to know, somewhere inside the description of the sound. */
function shapeOf(v: DataView, from: number, to: number): AacShape | null {
  for (let i = from; i + 4 <= to; i++) {
    if (v.getUint32(i) !== 0x65736473) continue; // "esds"
    // Descriptors one inside another; the one we want is number 5.
    for (let at = i + 8; at < to - 2; ) {
      const tag = v.getUint8(at++);
      let size = 0;
      for (let b = 0x80; b & 0x80 && at < to; ) {
        b = v.getUint8(at++);
        size = (size << 7) | (b & 0x7f);
      }
      if (tag === 3) at += 3;
      else if (tag === 4) at += 13;
      else if (tag === 5) {
        const bits = v.getUint16(at);
        const rate = (bits >> 7) & 15;
        // Five is AAC with an extra: underneath it is still the ordinary one.
        return rate < RATES.length ? { profile: Math.min(4, bits >> 11 === 5 ? 2 : bits >> 11), rate, channels: (bits >> 3) & 15 } : null;
      } else at += size;
    }
  }
  return null;
}

/** The sound of an .mp4 or .mov, playable on its own. Null if it has none we understand. */
export function soundOf(file: ArrayBuffer): Uint8Array<ArrayBuffer> | null {
  const v = new DataView(file);
  const moov = boxes(v, 0, v.byteLength).find((b) => b.type === "moov");
  if (!moov) return null;
  for (const trak of boxes(v, moov.start, moov.end).filter((b) => b.type === "trak")) {
    const stbl = inside(v, trak, "mdia/minf/stbl");
    const stsd = stbl && inside(v, stbl, "stsd");
    const kind = stsd && boxes(v, stsd.start + 8, stsd.end)[0];
    const shape = kind?.type === "mp4a" ? shapeOf(v, kind.start, kind.end) : null;
    const [stsz, stsc, stco] = ["stsz", "stsc", "stco"].map((t) => stbl && inside(v, stbl, t));
    const co64 = stbl && inside(v, stbl, "co64");
    const places = stco ?? co64;
    if (!shape || !stsz || !stsc || !places) continue;

    const same = v.getUint32(stsz.start + 4);
    const count = v.getUint32(stsz.start + 8);
    const sizeOf = (i: number) => same || v.getUint32(stsz.start + 12 + 4 * i);
    const runs = Array.from({ length: v.getUint32(stsc.start + 4) }, (_, i) => ({
      from: v.getUint32(stsc.start + 8 + 12 * i),
      each: v.getUint32(stsc.start + 12 + 12 * i),
    }));
    const chunks = v.getUint32(places.start + 4);
    const frames: Uint8Array[] = [];
    for (let c = 0, run = 0; c < chunks && frames.length < count; c++) {
      while (runs[run + 1] && c + 1 >= runs[run + 1].from) run++;
      let at = stco ? v.getUint32(places.start + 8 + 4 * c) : Number(v.getBigUint64(places.start + 8 + 8 * c));
      for (let k = 0; k < (runs[run]?.each ?? 0) && frames.length < count; k++) {
        const size = sizeOf(frames.length);
        if (at + size > file.byteLength) return null;
        frames.push(new Uint8Array(file, at, size));
        at += size;
      }
    }
    if (frames.length) return adts(frames, shape);
  }
  return null;
}
