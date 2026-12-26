/**
 * The one loudspeaker of the app. iPhone only lets an element play by itself
 * after it has played once in a tap, so everything goes through the same one,
 * unlocked with the first touch. It also means two things never sound at once.
 */
import { afterChime } from "./chimes";
import { mediaUrl } from "./media";

let speaker: HTMLAudioElement | null = null;
let turn = 0;

export const loudspeaker = () => (speaker ??= new Audio());
/** Whoever starts to play takes the turn; the previous one sees it is over. */
export const takeTurn = () => ++turn;
export const isTurn = (mine: number) => mine === turn;

export function silence(mine: number) {
  if (!isTurn(mine)) return;
  turn++;
  speaker?.pause();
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
  const a = loudspeaker();
  if (a.src) return;
  a.src = nothing();
  void a.play().catch(() => {});
}

/** Plays one clip. Resolves when it ends or something else starts to sound. */
export const playClip = (path: string, rate = 1) => playUrl(() => mediaUrl(path), rate);

export async function playUrl(find: () => string | Promise<string>, rate = 1): Promise<void> {
  const mine = takeTurn();
  const a = loudspeaker();
  a.pause();
  const url = await find();
  await afterChime();
  if (!isTurn(mine)) return;
  if (a.src !== url) a.src = url;
  a.currentTime = 0;
  a.playbackRate = rate;
  try {
    await a.play();
  } catch (e) {
    // Another sound took the turn, or the phone wants a tap first: the button is there.
    if (["AbortError", "NotAllowedError"].includes((e as Error).name)) return;
    throw e;
  }
  await finished(a, null, () => !isTurn(mine));
}

export function finished(a: HTMLAudioElement, end: number | null, cancelled: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const events = ["ended", "timeupdate", "pause", "error"] as const;
    const check = (e: Event) => {
      if (e.type === "timeupdate" && !(end !== null && a.currentTime >= end) && !cancelled()) return;
      events.forEach((name) => a.removeEventListener(name, check));
      if (e.type === "error") reject(a.error ?? new Error("audio"));
      else resolve();
    };
    events.forEach((name) => a.addEventListener(name, check));
  });
}

/** Has the next clips ready, so they sound the moment they are needed. */
export function prepare(clips: { path: string }[]) {
  for (const { path } of clips) void mediaUrl(path).then((url) => fetch(url)).catch(() => {});
}
