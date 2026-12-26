/** Opus sound in an Ogg file: what browsers other than Safari know how to make, and all of them play. */

const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
const crc = (bytes: Uint8Array) => bytes.reduce((c, b) => ((c << 8) ^ TABLE[((c >>> 24) ^ b) & 255]) >>> 0, 0);

const MAX_SEGMENTS = 255;
const segments = (packet: Uint8Array) => Math.floor(packet.length / 255) + 1;
const SERIAL = 0x67656e74;

function page(packets: Uint8Array[], samples: number, sequence: number, type: number): Uint8Array {
  // How long each packet is: as many 255 as needed, and what is left.
  const lacing = packets.flatMap((p) => [...new Array<number>(segments(p) - 1).fill(255), p.length % 255]);
  const head = 27 + lacing.length;
  const out = new Uint8Array(head + packets.reduce((n, p) => n + p.length, 0));
  const v = new DataView(out.buffer);
  out.set([0x4f, 0x67, 0x67, 0x53, 0, type]); // "OggS"
  v.setBigUint64(6, BigInt(samples), true);
  v.setUint32(14, SERIAL, true);
  v.setUint32(18, sequence, true);
  out[26] = lacing.length;
  out.set(lacing, 27);
  let at = head;
  for (const p of packets) {
    out.set(p, at);
    at += p.length;
  }
  v.setUint32(22, crc(out), true);
  return out;
}

/** `head` is what the encoder says about itself, `samples` how long it lasts at 48 kHz, `each` the length of a packet. */
export function oggOpus(head: Uint8Array, packets: Uint8Array[], samples: number, each = 960): Uint8Array<ArrayBuffer>[] {
  const skip = new DataView(head.buffer, head.byteOffset).getUint16(10, true);
  const tags = new TextEncoder().encode("OpusTags\x06\0\0\0gentag\0\0\0\0");
  const pages = [page([head], 0, 0, 2), page([tags], 0, 1, 0)];
  let group: Uint8Array[] = [];
  let used = 0;
  let done = 0;
  packets.forEach((p, i) => {
    group.push(p);
    used += segments(p);
    done++;
    const last = i === packets.length - 1;
    if (!last && used + segments(packets[i + 1]) <= MAX_SEGMENTS) return;
    pages.push(page(group, last ? skip + samples : done * each, pages.length, last ? 4 : 0));
    group = [];
    used = 0;
  });
  return pages as Uint8Array<ArrayBuffer>[];
}
