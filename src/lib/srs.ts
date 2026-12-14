import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from "ts-fsrs";
import { supabase, must } from "./supabase";
import type { CardRow, Item } from "./types";
import type { Settings } from "./settings";

export { Rating, State };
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

export function newCardFields() {
  return fromCard(createEmptyCard(new Date()));
}

/** Human interval label for each grade, e.g. { 1: "10m", 3: "3d" }. */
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
  const min = Math.round(ms / 60000);
  if (min < 60) return `${Math.max(1, min)}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d`;
  const mo = Math.round(d / 30);
  return mo < 12 ? `${mo}mo` : `${(d / 365).toFixed(1)}y`;
}

/**
 * Applies a review: updates the card, logs it, and spawns the production card
 * once a recognition card is stable enough.
 */
export async function reviewCard(
  row: CardRow,
  grade: Grade,
  durationMs: number,
  settings: Settings,
): Promise<CardRow> {
  const result = scheduler.next(toCard(row), new Date(), grade);
  const updated = must(
    await supabase.from("cards").update(fromCard(result.card)).eq("id", row.id).select().single(),
  ) as CardRow;

  must(
    await supabase.from("review_logs").insert({
      card_id: row.id,
      rating: grade,
      state: row.state,
      stability: result.card.stability,
      difficulty: result.card.difficulty,
      scheduled_days: result.card.scheduled_days,
      duration_ms: Math.min(durationMs, 5 * 60 * 1000),
    }),
  );

  if (
    row.direction === "recognition" &&
    updated.state === State.Review &&
    updated.stability >= settings.productionUnlockDays
  ) {
    await supabase
      .from("cards")
      .upsert({ item_id: row.item_id, direction: "production", ...newCardFields() }, {
        onConflict: "item_id,direction",
        ignoreDuplicates: true,
      });
  }
  return updated;
}

export type QueueCard = CardRow & { item: Item };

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

/**
 * Builds the review queue: due learning/review cards first, then new cards
 * (within today's limit, only from texts studied at least once, in collection order).
 */
export async function buildQueue(settings: Settings): Promise<{ due: QueueCard[]; fresh: QueueCard[] }> {
  const now = new Date().toISOString();
  const due = must(
    await supabase
      .from("cards")
      .select("*, item:items(*)")
      .neq("state", State.New)
      .eq("suspended", false)
      .lte("due", now)
      .order("due")
      .limit(500),
  ) as QueueCard[];

  const remaining = Math.max(0, settings.newCardsPerDay - (await newCardsDoneToday()));
  let fresh: QueueCard[] = [];
  if (remaining > 0) {
    const candidates = must(
      await supabase
        .from("cards")
        .select(
          "*, item:items!inner(*, text:texts!inner(position, status, first_studied_at, collection:collections!inner(position)))",
        )
        .eq("state", State.New)
        .eq("suspended", false)
        .not("item.text.first_studied_at", "is", null)
        .limit(1000),
    ) as Array<QueueCard & { item: Item & { text: { position: number; collection: { position: number } } } }>;

    candidates.sort(
      (a, b) =>
        a.item.text.collection.position - b.item.text.collection.position ||
        a.item.text.position - b.item.text.position ||
        // Recognition before production for the same item; then creation order.
        (a.direction === b.direction ? 0 : a.direction === "recognition" ? -1 : 1) ||
        a.created_at.localeCompare(b.created_at),
    );
    fresh = candidates.slice(0, remaining);
  }
  return { due, fresh };
}

export function isLeech(card: Pick<CardRow, "lapses">) {
  return card.lapses >= LEECH_LAPSES;
}
