/** What to do next: the cards that are due, or the next step of the path. One thing at a time. */
import { notify } from "./notice";
import { findApiKey } from "./openrouter";
import type { Langs } from "./languages";
import { currentStop, loadPath, nextStep, openStop } from "./path";
import type { Settings } from "./settings";
import { buildQueue, type QueueCard } from "./srs";
import { supabase, must } from "./supabase";
import { hasSound, loadText, translateSentences, voiceSentences } from "./texts";
import type { Item, Sentence, TextStep, TextWithSentences } from "./types";

export type Block =
  | { kind: "review"; cards: QueueCard[] }
  | {
      kind: "step"; step: TextStep; text: TextWithSentences; items: Item[];
      /** Sentences whose voice arrives once it has started. */
      late?: (onVoiced: (s: Sentence) => void) => () => void;
    };

/** Nothing: whatever comes next. `after`: the cards have just been done, so now it is the turn of the path. */
export type Want = { only?: "review"; after?: "review"; text?: string; step?: TextStep };

/** A handful of cards wakes you up; thirty before anything new is a chore. */
const CARDS_FIRST = 12;
const CARDS_ONLY = 30;

/** Null when there is nothing left to do. */
export async function planSession(want: Want, who: { userId: string; settings: Settings; langs: Langs; pathStart: number }): Promise<Block | null> {
  if (want.text && want.step) return stepBlock(want.text, want.step, who);
  const review = async (most: number): Promise<Block | null> => {
    const queue = await buildQueue(who.settings);
    // What is due comes before anything new.
    const cards = [...queue.due, ...queue.fresh].slice(0, most);
    return cards.length ? { kind: "review", cards } : null;
  };
  const path = async (): Promise<Block | null> => {
    const stops = await loadPath(who.langs);
    const stop = stops[currentStop(stops, who.pathStart)];
    const step = stop && nextStep(stop.steps);
    return step ? stepBlock(await openStop(stop, who.langs), step, who) : null;
  };
  if (want.only === "review") return review(CARDS_ONLY);
  if (want.after === "review") return (await path()) ?? review(CARDS_FIRST);
  return (await review(CARDS_FIRST)) ?? path();
}

async function stepBlock(textId: string, step: TextStep, { userId, settings, langs }: { userId: string; settings: Settings; langs: Langs }): Promise<Block> {
  const [text, items] = await Promise.all([
    loadText(textId),
    supabase.from("items").select("*").eq("text_id", textId).order("position").then((r) => must(r) as Item[]),
  ]);
  // Gentag's texts bring everything. Your own may still lack a translation or a voice:
  // they are asked for if possible, but what is already here is enough to practise.
  const key = await findApiKey();
  if (key && text.sentences.some((s) => !s.translation))
    text.sentences = await translateSentences(text.sentences, settings, langs).catch((e) => {
      notify((e as Error).message);
      return text.sentences;
    });
  if (!key || text.sentences.every(hasSound)) return { kind: "step", step, text, items };
  const late = await firstVoices((tell) => voiceSentences(userId, text.sentences, settings, langs.targetCode, tell));
  // The ones already here are there from the start: the first sentence plays as soon as it is seen.
  late((voiced) => (text.sentences = text.sentences.map((s) => (s.id === voiced.id ? voiced : s))))();
  return { kind: "step", step, text, items, late };
}

/** A long text takes minutes to record: a few voices are enough to start, and nobody waits more than this. */
const ENOUGH = 3;
const PATIENCE_MS = 8000;

async function firstVoices(record: (tell: (s: Sentence) => void) => Promise<unknown>) {
  const ready: Sentence[] = [];
  const waiting = new Set<(s: Sentence) => void>();
  await new Promise<void>((start) => {
    setTimeout(start, PATIENCE_MS);
    void record((s) => {
      ready.push(s);
      waiting.forEach((f) => f(s));
      if (ready.length >= ENOUGH) start();
    }).finally(start);
  });
  return (onVoiced: (s: Sentence) => void) => {
    ready.forEach(onVoiced);
    waiting.add(onVoiced);
    return () => void waiting.delete(onVoiced);
  };
}
