import { fsrs, generatorParameters, Rating, State, type Card, type Grade } from "ts-fsrs";
import { cache, keys, stale } from "./cache";
import { tr } from "./i18n";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { CardRow, Item, Sentence, TextRow } from "./types";
import type { Settings } from "./settings";

export { Rating, State, type Grade };
export const LEECH_LAPSES = 4;

const scheduler = fsrs(generatorParameters({ enable_fuzz: true, request_retention: 0.9 }));

function toCard(row: CardRow): Card {
  return {
    due: new Date(row.due),
    stability: row.stability,
    difficulty: row.difficulty,
    scheduled_days: row.scheduled_days,
    learning_steps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state as State,
    last_review: row.last_review ? new Date(row.last_review) : undefined,
  } as Card;
}

function fromCard(card: Card) {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : null,
  };
}

/** When each answer brings the card back, e.g. { 1: "10 min", 3: "3 days" }. */
export function previewIntervals(row: CardRow): Record<number, string> {
  const now = new Date();
  const out: Record<number, string> = {};
  for (const g of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) {
    const due = scheduler.next(toCard(row), now, g).card.due;
    out[g] = formatInterval(due.getTime() - now.getTime());
  }
  return out;
}

export function formatInterval(ms: number): string {
  const n = Math.max(1, Math.round(ms / 60_000));
  if (n < 60) return tr("in.minutes", { n });
  const h = Math.round(n / 60);
  if (h < 24) return tr("in.hours", { n: h });
  const d = Math.round(h / 24);
  if (d < 30) return tr("in.days", { n: d });
  const months = Math.round(d / 30);
  return months < 12 ? tr("in.months", { n: months }) : tr("in.years", { n: Math.round(d / 365) });
}

/** What an answer does to a card. Nothing is saved here. */
export function gradeCard(row: CardRow, grade: Grade, now: Date, settings: Pick<Settings, "productionUnlockDays">) {
  const fields = fromCard(scheduler.next(toCard(row), now, grade).card);
  const next: CardRow = { ...row, ...fields };
  // Once you understand it reliably, you start having to say it.
  const unlocksProduction =
    row.direction === "recognition" && next.state === State.Review && next.stability >= settings.productionUnlockDays;
  return { fields, next, unlocksProduction };
}

/**
 * Records an answer without waiting for the network: it goes to the outbox,
 * which saves the card and its log together. Returns the card as it is now.
 */
export function submitReview(row: CardRow, grade: Grade, durationMs: number, settings: Settings) {
  const now = new Date();
  const { fields, next, unlocksProduction } = gradeCard(row, grade, now, settings);
  const reviewId = crypto.randomUUID();
  outbox().add({
    id: reviewId,
    type: "review",
    args: {
      p_id: reviewId,
      p_card_id: row.id,
      p_prev_reps: row.reps,
      p_rating: grade,
      p_next: fields,
      p_duration_ms: Math.round(Math.min(durationMs, 5 * 60_000)),
      p_reviewed_at: now.toISOString(),
      p_unlock_production: unlocksProduction,
    },
  });
  // Answered: it is not waiting any more.
  const others = (list: QueueCard[]) => list.filter((c) => c.id !== row.id);
  cache.setQueriesData<Queue>({ queryKey: keys.queue }, (q) => q && { due: others(q.due), fresh: others(q.fresh), more: others(q.more) });
  return { reviewId, next };
}

export function undoReview(reviewId: string) {
  // Still on the device: it never happened. Otherwise the database takes it back.
  stale(keys.queue);
  if (outbox().cancel(reviewId)) return;
  outbox().add({ id: reviewId, type: "undo", args: { p_id: reviewId } });
}

/** With the picture of the sentence it comes from: most cards have none of their own. */
export type QueueCard = CardRow & { item: Item & { sentence?: (Sentence & { text: Pick<TextRow, "media_path" | "source_type"> }) | null } };
export const WITH_SENTENCE = "*, sentence:sentences(*, text:texts(media_path, source_type))";
const WITH_ITEM = `*, item:items(${WITH_SENTENCE})` as const;

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Number of new cards already introduced today. */
export async function newCardsDoneToday(): Promise<number> {
  const { count } = await supabase
    .from("review_logs")
    .select("id", { count: "exact", head: true })
    .eq("state", State.New)
    .gte("reviewed_at", startOfToday().toISOString());
  return count ?? 0;
}

/** `fresh`: the new ones that fit in a day. `more`: the next ones, for whoever wants to go on: the day's number warns, it doesn't stop anyone. */
export type Queue = { due: QueueCard[]; fresh: QueueCard[]; more: QueueCard[] };
/** How many more at a time. */
const MORE = 10;
export const queueQuery = ({ newCardsPerDay }: Pick<Settings, "newCardsPerDay">) => ({ queryKey: [...keys.queue, newCardsPerDay], queryFn: () => buildQueue({ newCardsPerDay }) });

/**
 * Builds the review queue: due learning/review cards first, then new cards: the
 * ones you added by hand and those of the texts you have studied, in that order.
 */
export async function buildQueue(settings: Pick<Settings, "newCardsPerDay">): Promise<Queue> {
  // Answers still on the device would make their cards look unanswered: send them
  // first, without waiting forever. The ones that don't make it are left out below.
  await Promise.race([outbox().flush(), new Promise((r) => setTimeout(r, 4000))]);
  const waiting = new Set(outbox().pending().filter((o) => o.type === "review").map((o) => o.args.p_card_id));

  const due = must(
    await supabase
      .from("cards")
      .select(WITH_ITEM)
      .neq("state", State.New)
      .eq("suspended", false)
      .lte("due", new Date().toISOString())
      .order("due")
      .limit(500),
  ) as QueueCard[];

  const remaining = Math.max(0, settings.newCardsPerDay - (await newCardsDoneToday()));
  const next = must(await supabase.rpc("next_new_cards", { p_limit: remaining + MORE }).select(WITH_ITEM)) as unknown as QueueCard[];
  const unanswered = (c: QueueCard) => !waiting.has(c.id);
  return { due: due.filter(unanswered), fresh: next.slice(0, remaining).filter(unanswered), more: next.slice(remaining).filter(unanswered) };
}

export function isLeech(card: Pick<CardRow, "lapses">) {
  return card.lapses >= LEECH_LAPSES;
}
