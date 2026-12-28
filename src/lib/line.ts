import type { Grade, QueueCard } from "./srs";

/**
 * The cards of a sitting in the order they are seen: the answered ones, that
 * you can go back to, and those still to come.
 */
export type Answered = { reviewId: string; card: QueueCard; grade: Grade };
export type Line = {
  done: Answered[];
  queue: QueueCard[];
  /** The one on the screen. Past the last answered one, it is the first of the queue. */
  at: number;
};

/** With nothing left to come, what you see on returning is the last card. */
export const position = ({ done, queue, at }: Line) => (queue.length ? Math.min(at, done.length) : Math.min(at, done.length - 1));

export function cardAt(line: Line): { card: QueueCard; grade: Grade | null } | null {
  const i = position(line);
  if (i < line.done.length) return line.done[i] ? { card: line.done[i].card, grade: line.done[i].grade } : null;
  return line.queue[0] ? { card: line.queue[0], grade: null } : null;
}

/**
 * What a new answer to the card on the screen takes back, the latest first:
 * the old one and whatever was answered about the same card after it.
 */
export function takenBack(line: Line): string[] {
  const i = position(line);
  const id = line.done[i]?.card.id;
  return line.done.slice(i).filter((d) => d.card.id === id).map((d) => d.reviewId).reverse();
}

/** The line after answering. `again` is the card, if it comes back in this sitting. */
export function answer(line: Line, given: Answered, again: QueueCard | null): Line {
  const i = position(line);
  const others = (d: Answered) => d.card.id !== given.card.id;
  return {
    done: [...line.done.slice(0, i), given, ...line.done.slice(i + 1).filter(others)],
    queue: [...line.queue.filter((c) => c.id !== given.card.id), ...(again ? [again] : [])],
    at: i + 1,
  };
}

/** Leaves the card on the screen for the end. Null if it is answered, or if it is already the last one. */
export function skipped(line: Line): Line | null {
  if (position(line) < line.done.length || line.queue.length < 2) return null;
  return { ...line, queue: [...line.queue.slice(1), line.queue[0]] };
}

/** Nothing else to see after the card on the screen. */
export const ended = (line: Line) => !line.queue.length && line.at >= line.done.length;
