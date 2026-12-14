import { supabase, must } from "./supabase";
import { LEECH_LAPSES } from "./srs";

export type Metrics = {
  cards: { total: number; new: number; learning: number; review: number; mature: number; leeches: number };
  reviews: {
    last30: number;
    perDay: { day: string; count: number }[];
    retention30: number | null; // share of non-"Again" answers on cards in review state
    minutesStudied30: number;
  };
  mnemonic: { withRetention: number | null; withoutRetention: number | null; withCount: number; withoutCount: number };
  texts: { total: number; studied: number; memorized: number };
  writings30: number;
  sessions30: number;
  leechSamples: { target: string; meaning: string; lapses: number; hasMnemonic: boolean }[];
};

type CardLite = { id: string; state: number; stability: number; lapses: number; item: { target: string; meaning: string; mnemonic: string | null } };
type LogLite = { card_id: string; rating: number; state: number; duration_ms: number | null; reviewed_at: string };

export async function computeMetrics(): Promise<Metrics> {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [cards, logs, texts, writings, sessions] = await Promise.all([
    supabase.from("cards").select("id, state, stability, lapses, item:items(target, meaning, mnemonic)").limit(20000),
    supabase.from("review_logs").select("card_id, rating, state, duration_ms, reviewed_at").gte("reviewed_at", since).limit(20000),
    supabase.from("texts").select("status"),
    supabase.from("writings").select("id", { count: "exact", head: true }).gte("created_at", since),
    supabase.from("study_sessions").select("id", { count: "exact", head: true }).gte("started_at", since),
  ]);
  const cardRows = must(cards) as unknown as CardLite[];
  const logRows = must(logs) as LogLite[];
  const textRows = must(texts) as { status: string }[];

  const byState = (s: number) => cardRows.filter((c) => c.state === s).length;
  const leeches = cardRows.filter((c) => c.lapses >= LEECH_LAPSES);

  const perDayMap = new Map<string, number>();
  for (let i = 29; i >= 0; i--) perDayMap.set(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), 0);
  for (const l of logRows) {
    const d = l.reviewed_at.slice(0, 10);
    if (perDayMap.has(d)) perDayMap.set(d, (perDayMap.get(d) ?? 0) + 1);
  }

  const reviewAnswers = logRows.filter((l) => l.state === 2);
  const retention = (list: LogLite[]) =>
    list.length ? list.filter((l) => l.rating > 1).length / list.length : null;

  const cardById = new Map(cardRows.map((c) => [c.id, c]));
  const withMn = reviewAnswers.filter((l) => cardById.get(l.card_id)?.item?.mnemonic);
  const withoutMn = reviewAnswers.filter((l) => !cardById.get(l.card_id)?.item?.mnemonic);

  return {
    cards: {
      total: cardRows.length,
      new: byState(0),
      learning: byState(1) + byState(3),
      review: byState(2),
      mature: cardRows.filter((c) => c.state === 2 && c.stability >= 21).length,
      leeches: leeches.length,
    },
    reviews: {
      last30: logRows.length,
      perDay: [...perDayMap].map(([day, count]) => ({ day, count })),
      retention30: retention(reviewAnswers),
      minutesStudied30: Math.round(logRows.reduce((s, l) => s + (l.duration_ms ?? 0), 0) / 60000),
    },
    mnemonic: {
      withRetention: retention(withMn),
      withoutRetention: retention(withoutMn),
      withCount: withMn.length,
      withoutCount: withoutMn.length,
    },
    texts: {
      total: textRows.length,
      studied: textRows.filter((t) => t.status !== "new").length,
      memorized: textRows.filter((t) => t.status === "memorized").length,
    },
    writings30: writings.count ?? 0,
    sessions30: sessions.count ?? 0,
    leechSamples: leeches
      .sort((a, b) => b.lapses - a.lapses)
      .slice(0, 10)
      .map((c) => ({ target: c.item.target, meaning: c.item.meaning, lapses: c.lapses, hasMnemonic: !!c.item.mnemonic })),
  };
}

const pct = (v: number | null) => (v === null ? "n/a" : `${Math.round(v * 100)}%`);

/** Compact text version of the metrics, for the coach. */
export function summarizeMetrics(m: Metrics): string {
  const activeDays = m.reviews.perDay.filter((d) => d.count > 0).length;
  return [
    `Cards: ${m.cards.total} total — ${m.cards.new} new, ${m.cards.learning} learning, ${m.cards.review} in review (${m.cards.mature} mature), ${m.cards.leeches} leeches.`,
    `Last 30 days: ${m.reviews.last30} reviews on ${activeDays}/30 days, ~${m.reviews.minutesStudied30} min in reviews, retention ${pct(m.reviews.retention30)}.`,
    `Retention with a mnemonic: ${pct(m.mnemonic.withRetention)} (${m.mnemonic.withCount} answers); without: ${pct(m.mnemonic.withoutRetention)} (${m.mnemonic.withoutCount} answers).`,
    `Texts: ${m.texts.total} total, ${m.texts.studied} studied, ${m.texts.memorized} memorized by heart.`,
    `Writings (30d): ${m.writings30}. Study sessions (30d): ${m.sessions30}.`,
    m.leechSamples.length
      ? `Worst leeches: ${m.leechSamples.map((l) => `"${l.target}" (${l.lapses} lapses${l.hasMnemonic ? ", has mnemonic" : ""})`).join("; ")}.`
      : "No leeches.",
  ].join("\n");
}

/** Whether a coach check-in is due (sessions or reviews since the last one). */
export async function coachCheckinDue(
  lastCheckin: string | null,
  everySessions: number,
  everyReviews: number,
): Promise<boolean> {
  const since = lastCheckin ?? "1970-01-01";
  const [s, r] = await Promise.all([
    supabase.from("study_sessions").select("id", { count: "exact", head: true }).gt("started_at", since),
    supabase.from("review_logs").select("id", { count: "exact", head: true }).gt("reviewed_at", since),
  ]);
  return (s.count ?? 0) >= everySessions || (r.count ?? 0) >= everyReviews;
}

/** Starts a study session row; returns a function that closes it with stats. */
export async function startSession(kind: "review" | "text" | "writing" | "recite", textId?: string) {
  const { data } = await supabase
    .from("study_sessions")
    .insert({ kind, text_id: textId ?? null })
    .select("id")
    .single();
  const id = data?.id as string | undefined;
  return async (stats: Record<string, unknown> = {}) => {
    if (id) await supabase.from("study_sessions").update({ ended_at: new Date().toISOString(), stats }).eq("id", id);
  };
}
