import { supabase } from "./supabase";

const BUCKET = "media";
/** Paths like "catalog/da/…" point to the shared, public pictures and voices. */
const CATALOG = "catalog/";

/** Uploads a blob under the user's folder and returns its storage path. */
export async function uploadMedia(userId: string, folder: string, blob: Blob, ext: string): Promise<string> {
  const path = `${userId}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: blob.type || undefined,
    upsert: false,
  });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}

export async function removeMedia(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p && !p.startsWith(CATALOG));
  if (list.length) await supabase.storage.from(BUCKET).remove(list);
}

const urlCache = new Map<string, { url: string; expires: number }>();
const URL_HOURS = 12;

/** URL for a media path. Private ones are signed, and last longer than any study session. */
export async function mediaUrl(path: string): Promise<string> {
  if (path.startsWith(CATALOG)) return supabase.storage.from("catalog").getPublicUrl(path.slice(CATALOG.length)).data.publicUrl;
  const hit = urlCache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, URL_HOURS * 3600);
  if (error || !data) throw new Error(error?.message ?? "No signed URL");
  urlCache.set(path, { url: data.signedUrl, expires: Date.now() + (URL_HOURS - 1) * 3600 * 1000 });
  return data.signedUrl;
}

/** Re-encodes an image as a small WebP (max side `maxSide` px). */
export async function toWebp(blob: Blob, maxSide = 512, quality = 0.8): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("WebP encoding failed"))), "image/webp", quality),
  );
}

/** Reads a blob as a data URL (for sending images to vision models). */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Extracts the audio track of a video (or any audio file) as 16 kHz mono WAV.
 * Keeps transcription uploads small: 5 minutes ≈ 9.6 MB, under Whisper's 25 MB cap.
 */
export async function extractAudioWav(file: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    const rate = 16000;
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    return encodeWav(rendered.getChannelData(0), rate);
  } finally {
    void ctx.close();
  }
}

function encodeWav(samples: Float32Array, rate: number): Blob {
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

/** File extension for a recorded blob's MIME type. */
export function audioExt(blob: Blob): string {
  if (blob.type.includes("mp4")) return "m4a";
  if (blob.type.includes("ogg")) return "ogg";
  if (blob.type.includes("wav")) return "wav";
  if (blob.type.includes("mpeg")) return "mp3";
  return "webm";
}
