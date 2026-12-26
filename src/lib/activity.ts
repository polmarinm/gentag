/**
 * Counts real practice, not time with the app open.
 *
 * Touching, typing or answering keeps the clock running for 30 seconds. While
 * something is playing or recording it runs on its own, up to 10 minutes
 * without touching anything. Pure logic: the caller passes the time in.
 */
export const IDLE_MS = 30_000;
export const HANDS_FREE_MS = 10 * 60_000;

export class ActivityMeter {
  private activeMs = 0;
  /** Time is accounted for up to here. */
  private cursor: number;
  private lastTouch: number;
  private handsFree = false;

  constructor(now: number) {
    this.cursor = now;
    this.lastTouch = now;
  }

  private settle(now: number) {
    const until = Math.min(now, this.lastTouch + (this.handsFree ? HANDS_FREE_MS : IDLE_MS));
    if (until > this.cursor) this.activeMs += until - this.cursor;
    this.cursor = Math.max(this.cursor, now);
  }

  touch(now: number) {
    this.settle(now);
    this.lastTouch = now;
  }

  /** Audio or the microphone started (true) or stopped (false). */
  setHandsFree(on: boolean, now: number) {
    if (on === this.handsFree) return;
    this.settle(now);
    this.handsFree = on;
    // Hearing something to the end is activity: it earns the usual 30 seconds.
    if (!on && now - this.lastTouch < HANDS_FREE_MS) this.lastTouch = now;
  }

  /** The app went to the background. Audio may keep playing there. */
  hide(now: number) {
    this.settle(now);
    if (!this.handsFree) this.lastTouch = now - IDLE_MS;
  }

  seconds(now: number): number {
    this.settle(now);
    return Math.floor(this.activeMs / 1000);
  }
}
