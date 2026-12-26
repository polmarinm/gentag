"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import { coachCheckinDue } from "@/lib/metrics";
import { buildQueue } from "@/lib/srs";
import { supabase } from "@/lib/supabase";

type CurrentText = { id: string; title: string; status: string };

/** The optional guided path: reviews → current text → new cards → writing. */
export default function TodayPage() {
  const { settings, profile, langs } = useApp();
  const [due, setDue] = useState<number | null>(null);
  const [fresh, setFresh] = useState(0);
  const [current, setCurrent] = useState<CurrentText | null>(null);
  const [wroteToday, setWroteToday] = useState(false);
  const [coachDue, setCoachDue] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
      setErr(null);
      try {
        const q = await buildQueue(settings);
        setDue(q.due.length);
        setFresh(q.fresh.length);

        // Current text: first not-yet-memorized text, in library order (studied ones first).
        const { data: texts } = await supabase
          .from("texts")
          .select("id, title, status, position, collection:collections(position, kind)")
          .neq("status", "memorized")
          .limit(500);
        const sorted = ((texts ?? []) as unknown as (CurrentText & { position: number; collection: { position: number; kind: string } | null })[])
          .filter((t) => t.collection?.kind !== "writing")
          .sort(
            (a, b) =>
              (a.status === "studied" ? 0 : 1) - (b.status === "studied" ? 0 : 1) ||
              (a.collection?.position ?? 0) - (b.collection?.position ?? 0) ||
              a.position - b.position,
          );
        setCurrent(sorted[0] ?? null);

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const { count } = await supabase.from("writings").select("id", { count: "exact", head: true }).gte("created_at", today.toISOString());
        setWroteToday((count ?? 0) > 0);

        setCoachDue(await coachCheckinDue(profile.last_coach_checkin_at, settings.coachEverySessions, settings.coachEveryReviews));
      } catch (e) {
        setErr(errText(e));
      }
  }, [settings, profile.last_coach_checkin_at]);
  useEffect(() => {
    void load();
  }, [load]);

  const steps = [
    {
      title: "Reviews",
      done: due === 0,
      body: due === null ? "…" : due ? `${due} cards due.` : "Nothing due.",
      href: "/review",
      cta: "Review",
      show: true,
    },
    {
      title: "Your current text",
      done: false,
      body: current
        ? `${current.title} — ${current.status === "new" ? "read and listen until you understand every word" : "listen again, read aloud, then try reciting it"}.`
        : "Add a text to your library to start.",
      href: current ? `/texts/${current.id}` : "/library",
      cta: current ? "Open text" : "Library",
      show: true,
    },
    {
      title: "New cards",
      done: fresh === 0,
      body: fresh ? `${fresh} new cards ready from studied texts.` : "No new cards available today.",
      href: "/review",
      cta: "Learn",
      show: fresh > 0,
    },
    {
      title: "Write something",
      done: wroteToday,
      body: wroteToday ? "Done for today." : `A few sentences in ${langs.target} about your day.`,
      href: "/writing",
      cta: "Write",
      show: true,
    },
  ].filter((s) => s.show);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="h1">Today</h1>
        <p className="text-sm text-muted">A suggested path. Everything is also in the menu — do it in any order.</p>
      </div>
      <ErrorNote message={err} onRetry={load} />

      {coachDue && (
        <Link href="/coach" className="panel flex items-center justify-between gap-3 border-accent/40 bg-accent-soft/40">
          <span className="text-sm">Your coach has enough new data for a check-in.</span>
          <span className="btn btn-primary">Check in</span>
        </Link>
      )}

      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} className={`panel flex items-center gap-4 ${s.done ? "opacity-60" : ""}`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${s.done ? "bg-accent text-white dark:text-black" : "bg-accent-soft text-accent"}`}>
              {s.done ? "✓" : i + 1}
            </span>
            <div className="flex-1">
              <p className="font-medium">{s.title}</p>
              <p className="text-sm text-muted">{s.body}</p>
            </div>
            {!s.done && <Link href={s.href} className="btn">{s.cta}</Link>}
          </li>
        ))}
      </ol>
      <p className="text-center text-xs text-muted">Keep something in {langs.target} playing in the background whenever you can.</p>
    </div>
  );
}
