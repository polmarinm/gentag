/**
 * The little sounds of the game, made on the spot: no files to download. They
 * are quiet and short, and the voice waits for them: what you came to hear is
 * the language.
 */
type Chime = "right" | "wrong" | "done" | "level";

/** [Hz, when it starts, how long it lasts] in seconds. */
const NOTES: Record<Chime, [number, number, number][]> = {
  right: [[659, 0, 0.09], [988, 0.08, 0.16]],
  wrong: [[262, 0, 0.12], [220, 0.1, 0.16]],
  done: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.12], [1047, 0.3, 0.35]],
  level: [[523, 0, 0.1], [784, 0.1, 0.1], [1047, 0.2, 0.1], [1319, 0.3, 0.16], [1047, 0.42, 0.1], [1568, 0.52, 0.45]],
};
const VOLUME = 0.12;

let context: AudioContext | null = null;
let enabled = true;
let busyUntil = 0;

export function setChimes(on: boolean) {
  enabled = on;
}

/** Call it from a tap: phones don't let anything sound before the first one. */
export function unlockChimes() {
  if (!enabled || typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  if (context.state !== "running") void context.resume().catch(() => {});
}

export function chime(name: Chime) {
  if (!enabled || !context || context.state !== "running") return;
  const start = context.currentTime + 0.01;
  let end = 0;
  for (const [hz, at, lasts] of NOTES[name]) {
    const note = context.createOscillator();
    const loud = context.createGain();
    note.type = "triangle";
    note.frequency.value = hz;
    loud.gain.setValueAtTime(0, start + at);
    loud.gain.linearRampToValueAtTime(VOLUME, start + at + 0.012);
    loud.gain.exponentialRampToValueAtTime(0.0001, start + at + lasts);
    note.connect(loud).connect(context.destination);
    note.start(start + at);
    note.stop(start + at + lasts + 0.02);
    end = Math.max(end, at + lasts);
  }
  busyUntil = Date.now() + end * 1000;
}

/** Until the chime is over. */
export const afterChime = () => {
  const ms = busyUntil - Date.now();
  return ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve();
};
