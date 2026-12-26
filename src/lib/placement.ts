/**
 * The two-minute test for those who don't start from zero: sentences from the
 * five levels, going up while you understand them. It finds the first level
 * where you need help, which is where your path starts.
 */
export const TOP_LEVEL = 5;
/** Out of four: three right and you understand the level, two wrong and you don't. */
export const PASS = 3;
export const MISS = 2;
export const OPTIONS = 4;

export type Progress = { level: number; right: number; wrong: number; going: "up" | "down" | null };
export type Outcome = { done: false; progress: Progress } | { done: true; level: number };

export const startAt = (level: number): Progress => ({ level, right: 0, wrong: 0, going: null });

export function answered(p: Progress, right: boolean): Outcome {
  const now = { ...p, right: p.right + (right ? 1 : 0), wrong: p.wrong + (right ? 0 : 1) };
  if (now.right >= PASS) {
    if (p.level === TOP_LEVEL) return { done: true, level: TOP_LEVEL };
    // We came down looking for one you understand: the next one is yours.
    if (p.going === "down") return { done: true, level: p.level + 1 };
    return { done: false, progress: { ...startAt(p.level + 1), going: "up" } };
  }
  if (now.wrong >= MISS) {
    if (p.going === "up" || p.level === 1) return { done: true, level: p.level };
    return { done: false, progress: { ...startAt(p.level - 1), going: "down" } };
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

/** Where the path starts for a level: its first text. */
export function pathStart(stops: { level: number; position: number }[], level: number): number {
  if (level <= 1) return 0;
  return Math.min(...stops.filter((s) => s.level >= level).map((s) => s.position), ...(stops.length ? [Math.max(...stops.map((s) => s.position))] : [0]));
}
