"use client";

import { Check, Flame, Play, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import Parrot from "@/components/Parrot";
import Ring from "@/components/Ring";
import { Level, StepRing } from "@/components/steps";
import { ErrorNote, errText, Loading, MediaImage } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { currentStop, isDone, loadPath, openStop, type Stop } from "@/lib/path";
import { loadPracticeDays } from "@/lib/practice";
import { computeStreak, localDay, weekSeconds, type PracticeDay } from "@/lib/progress";

/** The path, how the week is going, and one button. */
export default function TodayPage() {
  const t = useT();
  const { profile, langs } = useApp();
  const [stops, setStops] = useState<Stop[] | null>(null);
  const [days, setDays] = useState<PracticeDay[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [path, practised] = await Promise.all([loadPath(langs), loadPracticeDays()]);
      setStops(path);
      setDays(practised);
    } catch (e) {
      setErr(errText(e));
    }
  }, [langs]);
  useEffect(() => {
    void load();
  }, [load]);

  const today = localDay();
  const streak = computeStreak(days, today);
  const goal = profile.weekly_goal_minutes;
  const week = Math.round(weekSeconds(days, today) / 60);

  return (
    <>
      <header className="sticky top-0 z-20 -mx-4 -mt-3 flex items-center justify-between bg-background px-4 pb-2 pt-3">
        <Link href="/me" className={`flex items-center gap-1.5 text-xl font-black ${streak.practisedToday ? "text-build" : "text-muted"}`} aria-label={`${streak.current} ${t("streak", { n: streak.current })}`}>
          <Flame className={`size-8 ${streak.practisedToday ? "fill-current" : ""}`} /> {streak.current}
        </Link>
        <span className="text-xl font-black">{langs.targetCode ? <TargetName /> : "Gentag"}</span>
        <Link href="/me" aria-label={t("week.of", { n: week, goal })}>
          <Ring value={week / goal} className="size-12" width={12}><span className="text-xs font-black tabular-nums">{week}′</span></Ring>
        </Link>
      </header>

      <ErrorNote message={err} onRetry={load} />
      {!stops ? !err && <Loading /> : stops.length ? <Path stops={stops} at={currentStop(stops, profile.path_start)} onError={setErr} /> : <NoPath />}

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 bg-gradient-to-t from-background via-background/90 to-transparent px-4 pb-3 pt-8">
        <Link href="/learn" className="btn btn-primary btn-big pointer-events-auto mx-auto flex max-w-[30rem] text-xl"><Play className="size-7 fill-current" /> {t("start")}</Link>
      </div>
    </>
  );
}

function TargetName() {
  const { langs } = useApp();
  return <span lang={langs.targetCode}>{langs.targetNative}</span>;
}

/** Languages whose stories are not ready yet: your own texts are the way. */
function NoPath() {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <Parrot className="size-32" />
      <p className="text-lg font-bold">{t("path.none")}</p>
      <Link className="btn" href="/texts/new">{t("texts.add")}</Link>
    </div>
  );
}

/** How far each stop is to the side, in rem: the path winds down the screen. */
const WINDING = [0, 3.2, 4.6, 3.2, 0, -3.2, -4.6, -3.2];

function Path({ stops, at, onError }: { stops: Stop[]; at: number; onError: (m: string) => void }) {
  const { langs } = useApp();
  const t = useT();
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    setOpening(null);
    here.current?.scrollIntoView({ block: "center" });
  }, [at]);

  async function open(stop: Stop) {
    setOpening(stop.id);
    try {
      router.push(`/texts/${await openStop(stop, langs)}`);
    } catch (e) {
      onError(errText(e));
      setOpening(null);
    }
  }

  return (
    <ol className="flex flex-col items-center gap-5 pb-24 pt-6">
      {stops.map((stop, i) => {
        const done = isDone(stop.steps);
        const now = i === at;
        const newLevel = i === 0 || stops[i - 1].level !== stop.level;
        return (
          <li key={stop.id} ref={now ? here : undefined} className="flex w-full flex-col items-center">
            {newLevel && (
              <div className="mb-6 mt-2 flex w-full items-center gap-3 text-recite" aria-label={t("level", { n: stop.level })}>
                <span className="h-0.5 flex-1 bg-border" />
                <Level n={stop.level} />
                <span className="h-0.5 flex-1 bg-border" />
              </div>
            )}
            <button onClick={() => open(stop)} disabled={!!opening} aria-current={now ? "step" : undefined}
              className={`flex w-40 flex-col items-center gap-1.5 ${opening === stop.id ? "animate-pulse" : ""}`}
              style={{ transform: `translateX(${WINDING[i % WINDING.length]}rem)` }}>
              <StopFace stop={stop} state={done ? "done" : now ? "now" : i < at || at < 0 ? "open" : "later"} />
              <span lang={langs.targetCode} className={`text-center text-sm font-extrabold leading-tight ${now ? "text-base" : done ? "" : "text-muted"}`}>{stop.title}</span>
              {now && <span className="text-center text-sm leading-tight text-muted">{stop.titles[langs.baseCode] ?? stop.titles.en}</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Done: whole ring and a tick. Now: bigger and moving. Later: grey. */
function StopFace({ stop, state }: { stop: Stop; state: "done" | "now" | "open" | "later" }) {
  const size = state === "now" ? "size-32" : "size-24";
  return (
    <span className={`relative block ${size} ${state === "now" ? "animate-bob" : ""}`}>
      <StepRing steps={stop.steps} />
      <span className={`absolute inset-[11%] overflow-hidden rounded-full border-b-4 border-black/10 bg-accent-soft ${state === "later" ? "opacity-45 grayscale" : ""}`}>
        {stop.cover_path ? (
          <MediaImage path={stop.cover_path} alt="" className="h-full w-full rounded-none bg-white" />
        ) : (
          <span aria-hidden className={`flex h-full w-full items-center justify-center ${state === "now" ? "text-5xl" : "text-4xl"}`}>{stop.emoji}</span>
        )}
      </span>
      {state === "done" && (
        <span className={`absolute -end-1 bottom-0 flex size-9 items-center justify-center rounded-full border-4 border-background text-surface ${stop.steps.recite ? "bg-recite" : "bg-accent"}`}>
          {stop.steps.recite ? <Star className="size-4 fill-current" /> : <Check className="size-5" strokeWidth={4} />}
        </span>
      )}
      {state === "now" && (
        <span className="absolute -end-1 bottom-0 flex size-11 items-center justify-center rounded-full border-4 border-background bg-accent text-on-accent"><Play className="size-5 fill-current" /></span>
      )}
    </span>
  );
}
