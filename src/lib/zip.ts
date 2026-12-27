/** Files in one .zip, without compressing: pictures and sounds already are. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const UTF8 = 0x0800;

export class Zip {
  private parts: BlobPart[] = [];
  private index: Uint8Array<ArrayBuffer>[] = [];
  private at = 0;

  /** The blob keeps its bytes on disk, so a big account doesn't fill the memory of the phone. */
  async add(name: string, body: Blob, now = new Date()) {
    const crc = crc32(new Uint8Array(await body.arrayBuffer()));
    const file = new TextEncoder().encode(name);
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    /** What the file and the index have in common. */
    const facts = (v: DataView, o: number) => {
      v.setUint16(o, 20, true);
      v.setUint16(o + 2, UTF8, true);
      v.setUint16(o + 6, time, true);
      v.setUint16(o + 8, day, true);
      v.setUint32(o + 10, crc, true);
      v.setUint32(o + 14, body.size, true);
      v.setUint32(o + 18, body.size, true);
      v.setUint16(o + 22, file.length, true);
    };
    const head = new Uint8Array(30 + file.length);
    new DataView(head.buffer).setUint32(0, 0x04034b50, true);
    facts(new DataView(head.buffer), 4);
    head.set(file, 30);
    const entry = new Uint8Array(46 + file.length);
    const v = new DataView(entry.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    facts(v, 6);
    v.setUint32(42, this.at, true);
    entry.set(file, 46);
    this.parts.push(head, body);
    this.index.push(entry);
    this.at += head.length + body.size;
  }

  close(): Blob {
    const size = this.index.reduce((n, e) => n + e.length, 0);
    const end = new Uint8Array(22);
    const v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, this.index.length, true);
    v.setUint16(10, this.index.length, true);
    v.setUint32(12, size, true);
    v.setUint32(16, this.at, true);
    return new Blob([...this.parts, ...this.index, end], { type: "application/zip" });
  }
}
