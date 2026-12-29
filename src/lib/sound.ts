/**
 * The one loudspeaker of the app, and the one projector, for the clips. iPhone
 * only lets an element play by itself after it has played once in a tap, so
 * everything goes through the same two, unlocked with the first touch. They take
 * turns: two things never sound at once.
 */
import { afterChime } from "./chimes";
import { mediaUrl } from "./media";
import type { Take } from "./voices";

let speaker: HTMLAudioElement | null = null;
let film: HTMLVideoElement | null = null;
let turn = 0;

export const loudspeaker = () => (speaker ??= new Audio());
export function projector(): HTMLVideoElement {
  if (film) return film;
  film = document.createElement("video");
  // Without this, iPhone opens it on the whole screen.
  film.playsInline = true;
  film.disablePictureInPicture = true;
  film.preload = "auto";
  return film;
}
/** Whoever starts to play takes the turn; the previous one sees it is over. */
export const takeTurn = () => ++turn;
export const isTurn = (mine: number) => mine === turn;

export function silence(mine: number) {
  if (!isTurn(mine)) return;
  turn++;
  hush();
}
export function hush() {
  speaker?.pause();
  film?.pause();
}

/** Leaving a screen: whatever was sounding stops. */
export const stopSound = () => silence(turn);

/** A tenth of a second of nothing: a WAV with 800 silent samples. */
function nothing(): string {
  const bytes = new Uint8Array(44 + 800).fill(128);
  const v = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + 800, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, "data");
  v.setUint32(40, 800, true);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

/** Call it from a tap. */
export function unlockSound() {
  for (const a of [loudspeaker(), projector()]) {
    if (a.src) continue;
    a.src = nothing();
    void a.play().catch(() => {});
  }
}

/** Plays one clip. Resolves when it ends or something else starts to sound. */
export const playClip = (path: string, rate = 1) => playUrl(() => mediaUrl(path), rate);

/** Plays a recording, or only the piece of a clip where something is said. */
export async function playTake({ path, piece }: Take): Promise<void> {
  if (!piece) return playClip(path);
  const mine = takeTurn();
  const a = projector();
  hush();
  const url = await mediaUrl(path);
  await afterChime();
  if (!isTurn(mine)) return;
  await cue(a, url, piece.start);
  if (!isTurn(mine)) return;
  a.playbackRate = 1;
  if (!(await started(a))) return;
  await finished(a, piece.end, () => !isTurn(mine));
  if (isTurn(mine)) a.pause();
}

/** False if another sound took the turn, or the phone wants a tap first: the button is there. */
const started = (a: HTMLMediaElement) =>
  a.play().then(() => true, (e: Error) => {
    if (["AbortError", "NotAllowedError"].includes(e.name)) return false;
    throw e;
  });

export async function playUrl(find: () => string | Promise<string>, rate = 1): Promise<void> {
  const mine = takeTurn();
  const a = loudspeaker();
  hush();
  const url = await find();
  await afterChime();
  if (!isTurn(mine)) return;
  if (a.src !== url) a.src = url;
  a.currentTime = 0;
  a.playbackRate = rate;
  if (!(await started(a))) return;
  await finished(a, null, () => !isTurn(mine));
}

/** Resolves when it gets to `end`, or to its own; also when it is paused or no longer wanted. */
export function finished(a: HTMLMediaElement, end: number | null, cancelled: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const events = ["ended", "timeupdate", "pause", "error"] as const;
    let frame = 0;
    const over = () => (end !== null && a.currentTime >= end) || cancelled();
    const stop = (e?: Event) => {
      if (e?.type === "timeupdate" && !over()) return;
      cancelAnimationFrame(frame);
      events.forEach((name) => a.removeEventListener(name, stop));
      if (e?.type === "error") reject(a.error ?? new Error("audio"));
      else resolve();
    };
    // "timeupdate" comes four times a second: enough to let the next word slip in.
    const watch = () => {
      if (over()) stop();
      else frame = requestAnimationFrame(watch);
    };
    events.forEach((name) => a.addEventListener(name, stop));
    if (end !== null) frame = requestAnimationFrame(watch);
  });
}

const PATIENCE_MS = 4000;
const once = (a: HTMLMediaElement, name: string) =>
  new Promise<void>((done) => {
    const over = () => {
      clearTimeout(timer);
      a.removeEventListener(name, over);
      a.removeEventListener("error", over);
      done();
    };
    const timer = setTimeout(over, PATIENCE_MS);
    a.addEventListener(name, over);
    a.addEventListener("error", over);
  });

/** Loads a recording, if it wasn't there, and leaves it ready at one moment. */
export async function cue(a: HTMLMediaElement, url: string, at: number) {
  if (a.src !== url) {
    a.src = url;
    a.load();
  }
  if (a.readyState < HTMLMediaElement.HAVE_METADATA && !a.error) await once(a, "loadedmetadata");
  if (Math.abs(a.currentTime - at) < 0.05) return;
  const there = once(a, "seeked");
  a.currentTime = at;
  await there;
}

/** Has the next clips ready, so they sound the moment they are needed. */
export function prepare(clips: { path: string }[]) {
  for (const { path } of clips) void mediaUrl(path).then((url) => fetch(url)).catch(() => {});
}
