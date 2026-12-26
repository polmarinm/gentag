/** Days, weeks and streaks. Everything counts in the learner's own local days. */

export type PracticeDay = {
  day: string;
  /** Of real practice. */
  seconds: number;
  points: number;
  /** Cards and exercises answered, and how many exercises were right the first time. */
  answers: number;
  right: number;
  /** Steps of a text finished, and how many of them without a mistake. */
  steps: number;
  perfect: number;
  /** Words written and corrected. */
  words: number;
  /** Different ways of practising. */
  kinds: number;
};

/** A day counts for the streak from one real minute of practice. */
export const MIN_DAY_SECONDS = 60;
/** A shield is earned every 7 days practised and saves one missed day. */
export const SHIELD_EVERY = 7;
export const MAX_SHIELDS = 2;

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-26" in the device's time zone. */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Moves a day string by n days. Goes through UTC so clock changes don't matter. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week the day belongs to. */
export function weekStart(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

export function weekSeconds(days: PracticeDay[], today: string): number {
  const from = weekStart(today);
  return days.filter((d) => d.day >= from && d.day <= today).reduce((s, d) => s + d.seconds, 0);
}

export type Streak = { current: number; best: number; shields: number; practisedToday: boolean; savedDays: string[] };

/**
 * Replays the whole history, so there is no stored streak that could go wrong.
 * Today never breaks the streak: there is still time.
 */
export function computeStreak(days: PracticeDay[], today: string): Streak {
  const practised = new Set(days.filter((d) => d.seconds >= MIN_DAY_SECONDS && d.day <= today).map((d) => d.day));
  const out: Streak = { current: 0, best: 0, shields: 0, practisedToday: practised.has(today), savedDays: [] };
  if (!practised.size) return out;
  const first = [...practised].sort()[0];
  for (let day = first; day <= today; day = addDays(day, 1)) {
    if (practised.has(day)) {
      out.current++;
      out.best = Math.max(out.best, out.current);
      if (out.current % SHIELD_EVERY === 0) out.shields = Math.min(MAX_SHIELDS, out.shields + 1);
    } else if (day === today) break;
    else if (out.shields > 0 && out.current > 0) {
      out.shields--;
      out.savedDays.push(day);
    } else out.current = 0;
  }
  return out;
}
