/** What to do next: the words that are due, or the next step of the path. One thing at a time. */
import { cache, keys, recent } from "./cache";
import { itemsQuery } from "./items";
import { currentStop, nextTurn, openStop, pathQuery, type Stop, type Turn } from "./path";
import { getReady, type Who as Learner } from "./ready";
import { queueQuery, type Queue, type QueueCard } from "./srs";
import { hasSound, inLesson, openLesson, stepsQuery, textQuery } from "./texts";
import type { Item, Progress, TextStep, TextWithSentences } from "./types";

export type Block =
  | { kind: "review"; cards: QueueCard[] }
  /** `lesson` 0 is all the text. If not, `only` are the sentences of that lesson. */
  | { kind: "step"; step: TextStep; lesson: number; only?: number[]; text: TextWithSentences; items: Item[] };

/**
 * Nothing: whatever comes next. `after`: the words have just been done, so now it is the
 * turn of the path. A `text` without a `step` goes on with it, in that `lesson` if there is one.
 */
export type Want = { only?: "review"; after?: "review"; text?: string; lesson?: number; step?: TextStep };
export type Who = Learner & { pathStart: number };

/** A handful of cards wakes you up; thirty before anything new is a chore. */
const CARDS_FIRST = 12;
const CARDS_ONLY = 30;

export type Next<S = Pick<Stop, "title">> = { kind: "review"; cards: QueueCard[] } | ({ kind: "step"; stop: S } & Turn);

/** What is due comes before anything new. */
const first = ({ due, fresh }: Queue, most: number): Next<Stop> | null => {
  const cards = [...due, ...fresh].slice(0, most);
  return cards.length ? { kind: "review", cards } : null;
};

/** Decided with what is already here, so that the button can say what it does. */
export function whatNext(stops: Stop[], queue: Queue, pathStart: number, want: Pick<Want, "only" | "after"> = {}): Next<Stop> | null {
  // Whoever asks for words gets them, also past the new ones of the day.
  if (want.only === "review") return first(queue, CARDS_ONLY) ?? (queue.more.length ? { kind: "review", cards: queue.more } : null);
  const stop = stops[currentStop(stops, pathStart)];
  const turn = stop && nextTurn(stop.progress);
  const path: Next<Stop> | null = turn ? { kind: "step", stop, ...turn } : null;
  const cards = first(queue, CARDS_FIRST);
  return want.after === "review" ? (path ?? cards) : (cards ?? path);
}

/** What was seen a moment ago is good enough to start. */
const RECENT_MS = 10 * 60_000;

/** Null when there is nothing left to do. */
export async function planSession(want: Want, who: Who): Promise<Block | null> {
  if (want.text) {
    const turn = want.step ? { step: want.step, lesson: want.lesson ?? 0 } : nextTurn(await recent<Progress>(stepsQuery(want.text), RECENT_MS), want.lesson);
    if (turn) return stepBlock(want.text, turn, who);
  }
  const [stops, queue] = await Promise.all([
    want.only === "review" ? [] : recent(pathQuery(who.langs), RECENT_MS),
    recent(queueQuery(who.settings), RECENT_MS),
  ]);
  const next = whatNext(stops, queue, who.pathStart, want);
  if (next?.kind !== "step") return next;
  return stepBlock(await openStop(next.stop, who.langs), next, who);
}

/** Everything the next step needs, before it is asked for: then it opens at once. */
export async function prepareNext(stops: Stop[], who: Who): Promise<void> {
  const stop = stops[currentStop(stops, who.pathStart)];
  const turn = stop && nextTurn(stop.progress);
  if (!turn) return;
  const id = await openStop(stop, who.langs);
  const [text] = await Promise.all([recent(textQuery(id), RECENT_MS), recent(itemsQuery(id), RECENT_MS), recent(stepsQuery(id), RECENT_MS)]);
  if (turn.lesson) await openLesson(text, turn.lesson, who.langs.targetCode);
  void getReady(text, who);
}

/** With nothing to hear there is nothing to do, but nobody waits longer than this for the first voices. */
const PATIENCE_MS = 5000;

async function stepBlock(textId: string, { step, lesson }: Pick<Turn, "step" | "lesson">, who: Who): Promise<Block> {
  const [whole, items] = await Promise.all([recent(textQuery(textId), RECENT_MS), recent(itemsQuery(textId), RECENT_MS)]);
  const text = lesson ? await openLesson(whole, lesson, who.langs.targetCode) : whole;
  const only = lesson ? inLesson(text, lesson) : undefined;
  const heard = (t: TextWithSentences) => (only ? only.map((i) => t.sentences[i]) : t.sentences).some((s) => s && hasSound(s));
  // Gentag's texts bring everything. Your own may still lack something: it arrives while you practise.
  const work = getReady(text, who);
  if (!heard(text)) await somethingToHear(textId, heard, work);
  const now = cache.getQueryData<TextWithSentences>(keys.text(textId)) ?? text;
  return { kind: "step", step, lesson, items, text: now, ...(lesson && { only: inLesson(now, lesson) }) };
}

function somethingToHear(textId: string, heard: (t: TextWithSentences) => boolean, work: Promise<void>): Promise<void> {
  return new Promise((go) => {
    const stop = cache.getQueryCache().subscribe(() => {
      const now = cache.getQueryData<TextWithSentences>(keys.text(textId));
      if (now && heard(now)) done();
    });
    const timer = setTimeout(() => done(), PATIENCE_MS);
    function done() {
      stop();
      clearTimeout(timer);
      go();
    }
    void work.finally(done);
  });
}
