"use client";

import { BookHeart, BookOpen, Brain, CalendarDays, Clock, Lightbulb, Sprout, TreeDeciduous, TriangleAlert, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import Ring from "@/components/Ring";
import { ErrorNote, errText, Loading, TopBar } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { computeMetrics, type Metrics } from "@/lib/metrics";
import { loadPracticeDays } from "@/lib/practice";
import { addDays, localDay, MIN_DAY_SECONDS, type PracticeDay } from "@/lib/progress";

const DAYS = 30;
const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)} %`);

export default function StatsPage() {
  const t = useT();
  const { langs } = useApp();
  const [m, setM] = useState<Metrics | null>(null);
  const [practised, setPractised] = useState<PracticeDay[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    Promise.all([computeMetrics(), loadPracticeDays(addDays(localDay(), 1 - DAYS))])
      .then(([metrics, practised]) => {
        setM(metrics);
        setPractised(practised);
      })
      .catch((e) => setErr(errText(e)));
  }, []);
  useEffect(load, [load]);

  const top = <TopBar title={t("me.stats")} back="/me" />;
  if (!m) return <div className="space-y-5">{top}{err ? <ErrorNote message={err} onRetry={load} /> : <Loading />}</div>;
  const today = localDay();
  const perDay = Array.from({ length: DAYS }, (_, i) => {
    const day = addDays(today, i + 1 - DAYS);
    return { day, minutes: Math.round((practised.find((d) => d.day === day)?.seconds ?? 0) / 60) };
  });
  const max = Math.max(1, ...perDay.map((d) => d.minutes));
  const days = practised.filter((d) => d.seconds >= MIN_DAY_SECONDS).length;
  const { withRetention: helped, withoutRetention: without } = m.mnemonic;

  return (
    <div className="space-y-6">
      {top}
      <section className="flex flex-col items-center gap-2 text-center">
        <Ring value={m.reviews.retention30 ?? 0} className="size-40">
          <Brain className="size-7 text-accent" />
          <span className="text-3xl font-black tabular-nums">{pct(m.reviews.retention30)}</span>
        </Ring>
        <p className="font-extrabold">{t("stats.remember")}</p>
        <p className="text-sm text-muted">{t("stats.last30")}</p>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Fact icon={Clock} color="text-listen" value={`${m.minutesPractised30} min`} label={t("stats.practised")} />
        <Fact icon={CalendarDays} color="text-build" value={`${days}/${DAYS}`} label={t("stats.days")} />
      </div>

      <section className="panel space-y-3">
        <h2 className="font-extrabold">{t("stats.perDay")}</h2>
        <div className="flex h-28 items-end gap-0.5" role="img" aria-label={t("stats.perDay")}>
          {perDay.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.minutes} min`} className={`flex-1 rounded-t ${d.minutes ? "bg-accent" : "bg-border"}`} style={{ height: d.minutes ? `${Math.max(6, (d.minutes / max) * 100)}%` : 3 }} />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="h2">{t("stats.words")}</h2>
        <div className="grid grid-cols-3 gap-2">
          <Growth icon={Sprout} color="text-listen" value={m.cards.new + m.cards.learning} label={t("stats.starting")} />
          <Growth icon={Brain} color="text-accent" value={m.cards.review - m.cards.mature} label={t("stats.growing")} />
          <Growth icon={TreeDeciduous} color="text-recite" value={m.cards.mature} label={t("stats.solid")} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="h2">{t("stats.texts")}</h2>
        <div className="grid grid-cols-2 gap-3">
          <Fact icon={BookOpen} color="text-accent" value={String(m.texts.studied)} label={t("stats.studied")} />
          <Fact icon={BookHeart} color="text-recite" value={String(m.texts.memorized)} label={t("stats.byHeart")} />
        </div>
      </section>

      {m.leechSamples.length > 0 && (
        <section className="space-y-3">
          <h2 className="h2 flex items-center gap-2"><TriangleAlert className="size-5 text-danger" /> {t("stats.hard")}</h2>
          <ul className="grid grid-cols-1 gap-2">
            {m.leechSamples.map((l) => (
              <li key={l.target} className="panel flex items-center gap-3 p-3">
                <span className="min-w-0 flex-1 leading-tight">
                  <span lang={langs.targetCode} className="block font-extrabold">{l.target}</span>
                  <span className="text-sm text-muted">{l.meaning}</span>
                </span>
                {l.hasMnemonic && <Lightbulb className="size-5 text-recite" />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {helped !== null && without !== null && (
        <section className="panel space-y-3">
          <h2 className="flex items-center gap-2 font-extrabold"><Lightbulb className="size-5 text-recite" /> {t("stats.mnemonics")}</h2>
          <Compare label={t("stats.with")} share={helped} color="bg-recite" />
          <Compare label={t("stats.without")} share={without} color="bg-muted" />
        </section>
      )}
    </div>
  );
}

function Fact({ icon: Icon, color, value, label }: { icon: LucideIcon; color: string; value: string; label: string }) {
  return (
    <div className="panel flex items-center gap-3 p-3">
      <Icon className={`size-8 shrink-0 ${color}`} />
      <div className="leading-tight"><p className="text-xl font-black tabular-nums">{value}</p><p className="text-xs font-bold text-muted">{label}</p></div>
    </div>
  );
}

function Growth({ icon: Icon, color, value, label }: { icon: LucideIcon; color: string; value: number; label: string }) {
  return (
    <div className="panel flex flex-col items-center gap-0.5 p-3 text-center">
      <Icon className={`size-8 ${color}`} />
      <p className="text-2xl font-black tabular-nums">{value}</p>
      <p className="text-xs font-bold leading-tight text-muted">{label}</p>
    </div>
  );
}

function Compare({ label, share, color }: { label: string; share: number; color: string }) {
  return (
    <div className="space-y-1">
      <p className="flex justify-between text-sm font-bold"><span>{label}</span><span className="tabular-nums">{pct(share)}</span></p>
      <div className="h-3 overflow-hidden rounded-full bg-border"><div className={`h-full rounded-full ${color}`} style={{ width: `${share * 100}%` }} /></div>
    </div>
  );
}
