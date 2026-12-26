"use client";

import { useCallback, useEffect, useState } from "react";
import { ErrorNote, errText } from "@/components/ui";
import { computeMetrics, type Metrics } from "@/lib/metrics";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="panel">
      <p className="label">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export default function StatsPage() {
  const [m, setM] = useState<Metrics | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    computeMetrics().then(setM).catch((e) => setErr(errText(e)));
  }, []);
  useEffect(load, [load]);
  if (err) return <ErrorNote message={err} onRetry={load} />;
  if (!m) return <p className="text-sm text-muted">Counting…</p>;
  const max = Math.max(1, ...m.reviews.perDay.map((d) => d.count));
  const activeDays = m.reviews.perDay.filter((d) => d.count > 0).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Stats</h1>
        <p className="text-sm text-muted">Confidence isn&apos;t competence. These are the real numbers.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Retention (30d)" value={pct(m.reviews.retention30)} hint="answers not “Again” on review cards" />
        <Stat label="Reviews (30d)" value={m.reviews.last30} hint={`${activeDays}/30 active days`} />
        <Stat label="Practice (30d)" value={`${m.minutesPractised30} min`} hint="real practice, not app open" />
        <Stat label="Sessions (30d)" value={m.sessions30} />
      </div>

      <div className="panel">
        <p className="label">Reviews per day</p>
        <div className="flex h-32 items-end gap-1">
          {m.reviews.perDay.map((d) => (
            <div key={d.day} className="group relative flex-1">
              <div className="rounded-t bg-accent/80" style={{ height: `${(d.count / max) * 120}px`, minHeight: d.count ? 3 : 0 }} />
              <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-xs text-background group-hover:block">
                {d.day.slice(5)}: {d.count}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Cards" value={m.cards.total} hint={`${m.cards.new} new · ${m.cards.learning} learning`} />
        <Stat label="In review" value={m.cards.review} hint={`${m.cards.mature} mature (≥21 days)`} />
        <Stat label="Texts studied" value={`${m.texts.studied}/${m.texts.total}`} />
        <Stat label="Known by heart" value={m.texts.memorized} hint="anchor texts" />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="panel space-y-1">
          <p className="label">Do mnemonics help you?</p>
          <p className="text-sm">
            With mnemonic: <b>{pct(m.mnemonic.withRetention)}</b> <span className="text-muted">({m.mnemonic.withCount} answers)</span>
          </p>
          <p className="text-sm">
            Without: <b>{pct(m.mnemonic.withoutRetention)}</b> <span className="text-muted">({m.mnemonic.withoutCount} answers)</span>
          </p>
        </div>
        <div className="panel space-y-1">
          <p className="label">Leeches ({m.cards.leeches})</p>
          {m.leechSamples.length === 0 && <p className="text-sm text-muted">None. Nice.</p>}
          {m.leechSamples.map((l) => (
            <p key={l.target} className="text-sm">
              <b>{l.target}</b> <span className="text-muted">— {l.meaning} · {l.lapses} lapses{l.hasMnemonic ? " · 💡" : ""}</span>
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
