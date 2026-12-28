"use client";

import { useCallback, useEffect, useRef } from "react";
import { ActivityMeter } from "./activity";
import { keys } from "./cache";
import { localDay, type PracticeDay } from "./progress";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { PracticeKind } from "./types";

const SEND_EVERY_MS = 15_000;

/**
 * Counts practice while a screen is open and saves it as it grows, so closing
 * the app loses at most a few seconds. Nothing is saved until there has been
 * some real activity. `handsFree(true)` while audio plays or the mic records.
 */
export function usePractice(kind: PracticeKind, textId: string | null = null) {
  const meter = useRef<ActivityMeter | null>(null);
  const stats = useRef<Record<string, unknown>>({});

  useEffect(() => {
    const id = crypto.randomUUID();
    const startedAt = new Date();
    const m = new ActivityMeter(startedAt.getTime());
    meter.current = m;
    stats.current = {};
    let sent = 0;
    let told = stats.current;

    const save = () => {
      const seconds = m.seconds(Date.now());
      // A few seconds looking are nothing; an exercise done always counts.
      if ((seconds < 5 && !Object.keys(stats.current).length) || (seconds === sent && told === stats.current)) return;
      sent = seconds;
      told = stats.current;
      outbox().add({
        id,
        type: "practice",
        args: {
          p_id: id,
          p_kind: kind,
          p_text_id: textId,
          p_started_at: startedAt.toISOString(),
          p_ended_at: new Date().toISOString(),
          p_day: localDay(startedAt),
          p_seconds: seconds,
          p_stats: stats.current,
        },
      });
    };
    const touch = () => m.touch(Date.now());
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        m.hide(Date.now());
        save();
      } else touch();
    };
    const timer = setInterval(save, SEND_EVERY_MS);
    window.addEventListener("pointerdown", touch, { passive: true });
    window.addEventListener("keydown", touch);
    window.addEventListener("scroll", touch, { passive: true, capture: true });
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      window.removeEventListener("scroll", touch, { capture: true });
      document.removeEventListener("visibilitychange", visibility);
      save();
      meter.current = null;
    };
  }, [kind, textId]);

  const handsFree = useCallback((on: boolean) => meter.current?.setHandsFree(on, Date.now()), []);
  /** Adds to a count of this stretch of practice: what it says never repeats what the previous one said. */
  const count = useCallback((name: string, by = 1) => {
    stats.current = { ...stats.current, [name]: Math.max(0, ((stats.current[name] as number) ?? 0) + by) };
  }, []);
  const note = useCallback((more: Record<string, unknown>) => {
    stats.current = { ...stats.current, ...more };
  }, []);
  return { handsFree, note, count };
}

export async function loadPracticeDays(from: string | null = null): Promise<PracticeDay[]> {
  return must(await supabase.rpc("practice_days", { p_from: from })) as PracticeDay[];
}

export const daysQuery = { queryKey: keys.days, queryFn: () => loadPracticeDays() };
