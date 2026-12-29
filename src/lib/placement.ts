/**
 * The two-minute test for those who don't start from zero: sentences from the path,
 * going up while you understand them. It finds the first stretch of it where you need
 * help, which is where yours starts.
 */
import type { Stop } from "./path";

/** Out of four: three right and you understand the stretch, two wrong and you don't. */
export const PASS = 3;
export const MISS = 2;
export const OPTIONS = 4;
/** The basics are many lessons of one level: knowing the first ones is no reason to skip them all. */
const BASICS_AT_ONCE = 13;

/** A stretch of the path: its level, where it starts and its texts. */
export type Rung = { level: number; start: number; texts: string[] };

export function rungsOf(stops: Pick<Stop, "id" | "level" | "position" | "part">[]): Rung[] {
  const basics = stops.filter((s) => s.part === "basics");
  const stories = stops.filter((s) => s.part === "stories");
  const parts = Math.ceil(basics.length / BASICS_AT_ONCE);
  const size = Math.ceil(basics.length / parts);
  return [
    ...Array.from({ length: parts }, (_, i) => basics.slice(i * size, (i + 1) * size)),
    ...[...new Set(stories.map((s) => s.level))].map((level) => stories.filter((s) => s.level === level)),
  ]
    .map((g) => ({ level: Math.min(...g.map((s) => s.level)), start: Math.min(...g.map((s) => s.position)), texts: g.map((s) => s.id) }))
    .sort((a, b) => a.start - b.start)
    // The first one is the beginning, whatever its number.
    .map((r, i) => (i ? r : { ...r, start: 0 }));
}

/** Where the test begins for who says they are about at that level. */
export const rungAt = (rungs: Rung[], level: number) => (level <= 1 ? 0 : Math.max(0, rungs.findIndex((r) => r.level >= level)));

/** `at`: which stretch is being asked about. */
export type Progress = { at: number; right: number; wrong: number; going: "up" | "down" | null };
export type Outcome = { done: false; progress: Progress } | { done: true; at: number };

export const startAt = (at: number): Progress => ({ at, right: 0, wrong: 0, going: null });

export function answered(p: Progress, right: boolean, last: number): Outcome {
  const now = { ...p, right: p.right + (right ? 1 : 0), wrong: p.wrong + (right ? 0 : 1) };
  if (now.right >= PASS) {
    if (p.at >= last) return { done: true, at: last };
    // We came down looking for one you understand: the next one is yours.
    if (p.going === "down") return { done: true, at: p.at + 1 };
    return { done: false, progress: { ...startAt(p.at + 1), going: "up" } };
  }
  if (now.wrong >= MISS) {
    if (p.going === "up" || p.at === 0) return { done: true, at: p.at };
    return { done: false, progress: { ...startAt(p.at - 1), going: "down" } };
  }
  return { done: false, progress: now };
}

export type Candidate = { id: string; content: string; meaning: string };
export type Question<C extends Candidate = Candidate> = { sentence: C; options: string[] };

/** Names in a sentence: they would give the answer away on their own. */
const namesIn = (s: string) => new Set((s.match(/(?<=\S\s+)\p{Lu}\p{L}+/gu) ?? []).map((w) => w.toLowerCase()));

/** A sentence not used yet, and three wrong meanings that look like the right one. */
export function nextQuestion<C extends Candidate>(all: C[], used: Set<string>, random: () => number = Math.random): Question<C> | null {
  // Whole sentences, not half a dialogue nor a lone word.
  const good = all.filter((c) => c.content.length > 12 && !/["“”„«»]/.test(c.content));
  const pool = (good.length > OPTIONS * 4 ? good : all).filter((c) => !used.has(c.id));
  if (!pool.length) return null;
  const sentence = pool[Math.floor(random() * pool.length)];
  const names = namesIn(sentence.meaning);
  const others = [...new Set(all.map((c) => c.meaning))]
    .filter((m) => m !== sentence.meaning)
    .map((m) => {
      const shared = [...namesIn(m)].filter((n) => names.has(n)).length;
      return { m, far: Math.abs(m.length - sentence.meaning.length) + random() * 6 - Math.min(2, shared) * 20 + (/["“”„«»]/.test(m) ? 10 : 0) };
    })
    .sort((a, b) => a.far - b.far)
    .slice(0, OPTIONS - 1)
    .map((x) => x.m);
  if (others.length < OPTIONS - 1) return null;
  const options = [...others];
  options.splice(Math.floor(random() * OPTIONS), 0, sentence.meaning);
  return { sentence, options };
}
