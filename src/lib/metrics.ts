import { supabase, must } from "./supabase";

export type Metrics = {
  cards: { total: number; new: number; learning: number; review: number; mature: number; leeches: number };
  reviews: {
    last30: number;
    perDay: { day: string; count: number }[];
    retention30: number | null; // share of non-"Again" answers on cards in review state
    minutesReviewing30: number;
  };
  /** Real practice of every kind, not only reviews. */
  minutesPractised30: number;
  mnemonic: { withRetention: number | null; withoutRetention: number | null; withCount: number; withoutCount: number };
  texts: { total: number; studied: number; memorized: number };
  writings30: number;
  sessions30: number;
  leechSamples: { target: string; meaning: string; lapses: number; hasMnemonic: boolean }[];
};

type Raw = {
  cards: Metrics["cards"];
  reviews: { total: number; ms: number; graded: number; recalled: number; graded_mnemonic: number; recalled_mnemonic: number };
  per_day: { day: string; count: number }[];
  texts: Metrics["texts"];
  writings: number;
  sessions: number;
  seconds: number;
  leeches: { target: string; meaning: string; lapses: number; has_mnemonic: boolean }[];
};

const share = (part: number, whole: number) => (whole ? part / whole : null);

/** Counted in the database: the API never returns more than 1000 rows at once. */
export async function computeMetrics(): Promise<Metrics> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const r = must(await supabase.rpc("learning_stats", { p_tz: tz, p_days: 30 })) as Raw;
  const { graded, recalled, graded_mnemonic: gradedMn, recalled_mnemonic: recalledMn } = r.reviews;
  return {
    cards: r.cards,
    reviews: {
      last30: r.reviews.total,
      perDay: r.per_day,
      retention30: share(recalled, graded),
      minutesReviewing30: Math.round(r.reviews.ms / 60000),
    },
    minutesPractised30: Math.round(r.seconds / 60),
    mnemonic: {
      withRetention: share(recalledMn, gradedMn),
      withoutRetention: share(recalled - recalledMn, graded - gradedMn),
      withCount: gradedMn,
      withoutCount: graded - gradedMn,
    },
    texts: r.texts,
    writings30: r.writings,
    sessions30: r.sessions,
    leechSamples: r.leeches.map((l) => ({ target: l.target, meaning: l.meaning, lapses: l.lapses, hasMnemonic: l.has_mnemonic })),
  };
}

const pct = (v: number | null) => (v === null ? "n/a" : `${Math.round(v * 100)}%`);

/** Compact text version of the metrics, for the coach. */
export function summarizeMetrics(m: Metrics): string {
  const activeDays = m.reviews.perDay.filter((d) => d.count > 0).length;
  return [
    `Cards: ${m.cards.total} total — ${m.cards.new} new, ${m.cards.learning} learning, ${m.cards.review} in review (${m.cards.mature} mature), ${m.cards.leeches} leeches.`,
    `Last 30 days: ${m.minutesPractised30} min of real practice, of which ~${m.reviews.minutesReviewing30} min answering cards; ${m.reviews.last30} reviews on ${activeDays}/30 days, retention ${pct(m.reviews.retention30)}.`,
    `Retention with a mnemonic: ${pct(m.mnemonic.withRetention)} (${m.mnemonic.withCount} answers); without: ${pct(m.mnemonic.withoutRetention)} (${m.mnemonic.withoutCount} answers).`,
    `Texts: ${m.texts.total} total, ${m.texts.studied} studied, ${m.texts.memorized} memorized by heart.`,
    `Writings (30d): ${m.writings30}. Study sessions (30d): ${m.sessions30}.`,
    m.leechSamples.length
      ? `Worst leeches: ${m.leechSamples.map((l) => `"${l.target}" (${l.lapses} lapses${l.hasMnemonic ? ", has mnemonic" : ""})`).join("; ")}.`
      : "No leeches.",
  ].join("\n");
}

/** Shorter visits are a glance, not a session. The database uses the same minute. */
const SESSION_SECONDS = 60;

/** Whether a coach check-in is due (sessions or reviews since the last one). */
export async function coachCheckinDue(lastCheckin: string | null, everySessions: number, everyReviews: number): Promise<boolean> {
  const since = lastCheckin ?? "1970-01-01";
  const [s, r] = await Promise.all([
    supabase.from("study_sessions").select("id", { count: "exact", head: true }).gt("started_at", since).gte("seconds", SESSION_SECONDS),
    supabase.from("review_logs").select("id", { count: "exact", head: true }).gt("reviewed_at", since),
  ]);
  return (s.count ?? 0) >= everySessions || (r.count ?? 0) >= everyReviews;
}
