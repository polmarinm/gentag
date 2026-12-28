/**
 * Cutting a recording and making it small, in the phone itself: whatever is cut
 * off never leaves it. The library that does it weighs, so it only comes when
 * there is something to cut.
 */
import type { Input, InputVideoTrack, VideoSample } from "mediabunny";
import { tr } from "./i18n";
import { decode, encodePicture } from "./media";
import { encodeWav } from "./speech";

/** Longer than this is no longer a scene. */
export const MAX_CLIP_S = 180;
export const MIN_CLIP_S = 1;
/** What a picture needs so that you can follow what happens, as a video site would do it. */
const SHORT_SIDE = 480;
const FRAMES = 25;
/** Safari only makes an older kind of video, which below this falls apart. It ends up spending some 650. */
const pictureBps = () => (/apple/i.test(navigator.vendor) ? 1_000_000 : 250_000);
const SOUND_BPS = 80_000;
/** The part at the bottom where subtitles go: two lines and some air. */
export const SUBTITLES = 0.22;
/** The stills that stand for each sentence. */
const STILL_SIDE = 480;

const bunny = () => import("./bunny");

async function open(file: Blob): Promise<Input> {
  const { Input, BlobSource, MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, ADTS, OGG, FLAC } = await bunny();
  return new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, ADTS, OGG, FLAC] });
}

export type Shape = { duration: number; video: boolean };

/** How long it is and whether there is anything to see. */
export async function shapeOf(file: Blob): Promise<Shape> {
  const input = await open(file);
  try {
    const [picture, sound] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    if (!sound) throw new Error(tr("err.noSound"));
    return { duration: await input.computeDuration(), video: !!picture };
  } catch (e) {
    throw e instanceof Error && e.message === tr("err.noSound") ? e : new Error(tr("err.cantOpen"));
  } finally {
    input.dispose();
  }
}

async function* framesOf(track: InputVideoTrack, times: number[], shortSide: number) {
  const { CanvasSink } = await bunny();
  const [w, h] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
  const scale = Math.min(1, shortSide / Math.min(w, h));
  const sink = new CanvasSink(track, { width: Math.round(w * scale), height: Math.round(h * scale), fit: "fill", poolSize: 1 });
  for await (const frame of sink.canvasesAtTimestamps(times)) yield frame ? (frame.canvas as HTMLCanvasElement) : null;
}

/** Small pictures along a video, to see where to cut. They arrive one by one; none, if this browser can't read it. */
export async function filmstrip(file: Blob, times: number[], shortSide: number, onFrame: (i: number, frame: HTMLCanvasElement) => void, on: AbortSignal) {
  const input = await open(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return;
    let i = 0;
    for await (const frame of framesOf(track, times, shortSide)) {
      if (on.aborted) return;
      if (frame) onFrame(i, frame);
      i++;
    }
  } finally {
    input.dispose();
  }
}

/** A still of the video at each of these moments. Null where there was none to take. */
export async function stillsOf(clip: Blob, times: number[]): Promise<({ blob: Blob; ext: string } | null)[]> {
  const input = await open(clip);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return times.map(() => null);
    const out: ({ blob: Blob; ext: string } | null)[] = [];
    for await (const frame of framesOf(track, times, STILL_SIDE)) out.push(frame && (await encodePicture(frame, 0.7).catch(() => null)));
    return out;
  } finally {
    input.dispose();
  }
}

/** How loud it is along the way, from 0 to 1, to see where someone is talking. Empty if it is too long to look at whole. */
export async function levelsOf(file: Blob, perSecond: number): Promise<number[]> {
  if (file.size > 40 * 1024 * 1024) return [];
  const ctx = new AudioContext();
  try {
    const all = await decode(ctx, file);
    const samples = all.getChannelData(0);
    const each = Math.floor(all.sampleRate / perSecond);
    const levels = Array.from({ length: Math.floor(samples.length / each) }, (_, i) => {
      let most = 0;
      for (let k = i * each; k < (i + 1) * each; k += 8) most = Math.max(most, Math.abs(samples[k]));
      return most;
    });
    const top = levels.reduce((a, b) => Math.max(a, b), 0.01);
    return levels.map((l) => l / top);
  } catch {
    return [];
  } finally {
    void ctx.close();
  }
}

/** `noSubtitles`: without the bottom of the picture, where they give away what is said. */
export type Piece = { from: number; to: number; video: boolean; noSubtitles?: boolean };

/** An even number: the encoder accepts no other. */
const even = (n: number) => 2 * Math.round(n / 2);

/**
 * Each picture is drawn whole and what goes past the bottom falls outside.
 * Safari squeezes all of it in when it is asked for just a part of a video's picture.
 */
function topOnly(width: number, height: number, whole: number) {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.imageSmoothingQuality = "high";
  return {
    processedWidth: width,
    processedHeight: height,
    process: (picture: VideoSample) => {
      picture.draw(ctx, 0, 0, width, whole);
      return canvas;
    },
  };
}

/**
 * The piece between two moments, small. Where the phone can't make the sound
 * smaller, it takes it as it is, and cuts it all the same.
 */
export async function cut(file: Blob, { from, to, video, noSubtitles }: Piece, onProgress: (share: number) => void): Promise<{ blob: Blob; ext: string }> {
  const { Output, Mp4OutputFormat, BufferTarget, Conversion, Quality, canEncodeAudio, canEncodeVideo } = await bunny();
  const input = await open(file);
  try {
    const [picture, sound] = await Promise.all([video ? input.getPrimaryVideoTrack() : null, input.getPrimaryAudioTrack()]);
    if (!sound) throw new Error(tr("err.noSound"));
    const canShrinkSound = (await sound.canDecode()) && (await canEncodeAudio("aac", { quality: new Quality({ bitrate: SOUND_BPS }) }));
    const isAac = (await sound.getCodec()) === "aac";
    if (!picture && !canShrinkSound && !isAac) return await cutSound(file, from, to);

    let size = {};
    if (picture) {
      if (!(await picture.canDecode()) || !(await canEncodeVideo("avc"))) throw new Error(tr("err.oldBrowser"));
      const [w, whole] = [await picture.getDisplayWidth(), await picture.getDisplayHeight()];
      const h = noSubtitles ? Math.round(whole * (1 - SUBTITLES)) : whole;
      const scale = Math.min(1, SHORT_SIDE / Math.min(w, whole));
      const { averagePacketRate } = await picture.computePacketStats(100);
      const [width, height] = [even(w * scale), even(h * scale)];
      size = { ...(noSubtitles ? topOnly(width, height, whole * scale) : { width, height, fit: "fill" }), ...(averagePacketRate > FRAMES + 1 && { frameRate: FRAMES }) };
    }
    const target = new BufferTarget();
    // The index first: that way it starts to play before all of it has arrived.
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const work = await Conversion.init({
      input, output, tracks: "primary", trim: { start: from, end: to }, tags: {}, showWarnings: false,
      // What the phone wrote in it, like the place where it was filmed, stays behind.
      video: picture ? { ...size, codec: "avc", quality: new Quality({ bitrate: pictureBps() }), keyFrameInterval: 2 } : { discard: true },
      audio: canShrinkSound ? { codec: "aac", quality: new Quality({ bitrate: SOUND_BPS }) } : {},
    });
    if (!work.isValid || output.tracks.length < (picture ? 2 : 1)) throw new Error(tr("err.oldBrowser"));
    work.onProgress = onProgress;
    await work.execute();
    return { blob: new Blob([target.buffer!], { type: picture ? "video/mp4" : "audio/mp4" }), ext: picture ? "mp4" : "m4a" };
  } finally {
    input.dispose();
  }
}

/** The long way round, for the browsers that only know how to play sound. */
async function cutSound(file: Blob, from: number, to: number): Promise<{ blob: Blob; ext: string }> {
  const rate = 16_000;
  const ctx = new AudioContext();
  try {
    const all = await decode(ctx, file);
    const offline = new OfflineAudioContext(1, Math.ceil((to - from) * rate), rate);
    const src = offline.createBufferSource();
    src.buffer = all;
    src.connect(offline.destination);
    src.start(0, from, to - from);
    return { blob: encodeWav((await offline.startRendering()).getChannelData(0), rate), ext: "wav" };
  } finally {
    void ctx.close();
  }
}

/** What is chosen to begin with: all of it, if it fits. */
export const firstPiece = (duration: number) => ({ from: 0, to: duration > MAX_CLIP_S ? 60 : duration });

/** Where the two ends can be: in order, inside the recording and not too far from each other. */
export function moveEnd(now: { from: number; to: number }, which: "from" | "to", at: number, duration: number): { from: number; to: number } {
  if (which === "from") {
    const from = Math.min(Math.max(0, at), duration - Math.min(MIN_CLIP_S, duration));
    return { from, to: Math.min(duration, Math.max(from + MIN_CLIP_S, Math.min(now.to, from + MAX_CLIP_S))) };
  }
  const to = Math.max(Math.min(duration, at), Math.min(MIN_CLIP_S, duration));
  return { to, from: Math.max(0, Math.min(to - MIN_CLIP_S, Math.max(now.from, to - MAX_CLIP_S))) };
}
