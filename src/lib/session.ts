/** What to do next: some cards that are due and the next step of the path. */
import { getApiKey } from "./openrouter";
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

/** Nothing: whatever comes next. */
export type Want = { only?: "review"; text?: string; step?: TextStep };

/** A handful of cards wakes you up; thirty before anything new is a chore. */
const CARDS_FIRST = 12;
const CARDS_ONLY = 30;

export async function planSession(want: Want, who: { userId: string; settings: Settings; langs: Langs; pathStart: number }): Promise<Block[]> {
  if (want.text && want.step) return [await stepBlock(want.text, want.step, who)];
  const [queue, stops] = await Promise.all([buildQueue(who.settings), want.only === "review" ? [] : loadPath(who.langs)]);
  // What is due comes before anything new.
  const cards = [...queue.due, ...queue.fresh].slice(0, want.only === "review" ? CARDS_ONLY : CARDS_FIRST);
  const blocks: Block[] = cards.length ? [{ kind: "review", cards }] : [];
  const stop = stops[currentStop(stops, who.pathStart)];
  const step = stop && nextStep(stop.steps);
  if (stop && step) blocks.push(await stepBlock(await openStop(stop, who.langs), step, who));
  return blocks;
}

async function stepBlock(textId: string, step: TextStep, { userId, settings, langs }: { userId: string; settings: Settings; langs: Langs }): Promise<Block> {
  const [text, items] = await Promise.all([
    loadText(textId),
    supabase.from("items").select("*").eq("text_id", textId).order("position").then((r) => must(r) as Item[]),
  ]);
  // Gentag's texts bring everything. Your own may still lack a translation or a voice.
  if (text.sentences.some((s) => !s.translation) && (step !== "listen" || getApiKey()))
    text.sentences = await translateSentences(text.sentences, settings, langs);
  if (!getApiKey() || text.sentences.every(hasSound)) return { kind: "step", step, text, items };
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
