import { soundOf } from "./aac";
import { tr } from "./i18n";
import { encodeWav } from "./speech";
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

/** Makes a picture small: a WebP or, where the browser can't make one (iPhone), a JPEG. */
export async function shrink(blob: Blob, maxSide = 512, quality = 0.8): Promise<{ blob: Blob; ext: string }> {
  const bitmap = await createImageBitmap(blob).catch(() => {
    throw new Error(tr("err.photo"));
  });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const pen = canvas.getContext("2d")!;
  // A JPEG has no transparency: without this it would come out black.
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return encodePicture(canvas, quality);
}

export async function encodePicture(canvas: HTMLCanvasElement, quality: number): Promise<{ blob: Blob; ext: string }> {
  const make = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // Asked for something it doesn't know, a browser answers with an enormous PNG.
  const webp = await make("image/webp");
  if (webp?.type === "image/webp") return { blob: webp, ext: "webp" };
  const jpeg = await make("image/jpeg");
  if (!jpeg) throw new Error(tr("err.photo"));
  return { blob: jpeg, ext: "jpg" };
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

export async function decode(ctx: AudioContext, file: Blob): Promise<AudioBuffer> {
  try {
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    // An iPhone doesn't open the videos it films itself: take the sound out for it.
    const sound = soundOf(await file.arrayBuffer());
    if (!sound) throw new Error(tr("err.noSound"));
    return await ctx.decodeAudioData(sound.buffer);
  }
}

/**
 * Extracts the audio track of a video (or any audio file) as 16 kHz mono WAV.
 * Keeps transcription uploads small: 5 minutes ≈ 9.6 MB, under the 25 MB most of them take.
 */
export async function extractAudioWav(file: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  try {
    const decoded = await decode(ctx, file);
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

/** File extension for a recorded blob's MIME type. */
export function audioExt(blob: Blob): string {
  if (blob.type.includes("mp4")) return "m4a";
  if (blob.type.includes("ogg")) return "ogg";
  if (blob.type.includes("wav")) return "wav";
  if (blob.type.includes("mpeg")) return "mp3";
  return "webm";
}
