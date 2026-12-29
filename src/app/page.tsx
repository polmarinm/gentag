"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpen, Check, Clapperboard, Flame, MessageCircle, Play, Plus, SkipForward, Star, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import NextUp from "@/components/NextUp";
import NoTexts from "@/components/NoTexts";
import { TodayRings } from "@/components/Rings";
import { Level, StepRing } from "@/components/steps";
import { ErrorNote, errText, Loading, MediaImage } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { afterStop, currentStop, isDone, openStop, pathQuery, type Stop } from "@/lib/path";
import { gameOf } from "@/lib/game";
import { daysQuery } from "@/lib/practice";
import { localDay } from "@/lib/progress";
import { prepareNext, whatNext } from "@/lib/session";
import { queueQuery } from "@/lib/srs";

/** The medals are not on this page: what they need is not asked for. */
const NO_TOTALS = { solid: 0, by_heart: 0, own_texts: 0 };

/** The path, how the day is going, and one button that says what it does. */
export default function TodayPage() {
  const t = useT();
  const { userId, profile, settings, langs } = useApp();
  const path = useQuery(pathQuery(langs));
  const queue = useQuery(queueQuery(settings));
  const days = useQuery(daysQuery);
  const [failed, setErr] = useState<string | null>(null);
  const stops = path.data;
  const { streak, rings } = gameOf(days.data ?? [], NO_TOTALS, localDay(), profile);
  const next = stops && queue.data ? whatNext(stops, queue.data, profile.path_start) : undefined;
  /** No texts and no cards: Start would lead nowhere. */
  const bare = next === null && !stops?.length;

  // The next step, ready before it is asked for.
  useEffect(() => {
    if (stops) void prepareNext(stops, { userId, settings, langs, pathStart: profile.path_start }).catch(() => {});
  }, [stops, userId, settings, langs, profile.path_start]);

  // What is on screen is worth more than knowing that it couldn't be renewed.
  const err = failed ?? (!stops && path.error ? errText(path.error) : null);
  return (
    <>
      <header className="sticky top-0 z-20 -mx-4 -mt-3 flex items-center justify-between bg-background px-4 pb-2 pt-3">
        <Link href="/me" className={`flex min-h-11 min-w-11 items-center gap-1.5 text-xl font-black ${streak.practisedToday ? "text-build" : "text-muted"}`} aria-label={`${streak.current} ${t("streak", { n: streak.current })}`}>
          <Flame className={`size-8 ${streak.practisedToday ? "fill-current" : ""}`} /> {streak.current}
        </Link>
        <span className="text-xl font-black">{langs.targetCode ? <TargetName /> : "Gentag"}</span>
        <TodayRings rings={rings} />
      </header>

      <ErrorNote message={err} onRetry={() => { setErr(null); void path.refetch(); }} />
      {!stops ? !err && <Loading /> : stops.length ? <Path stops={stops} at={currentStop(stops, profile.path_start)} onError={setErr} /> : <NoTexts />}

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 bg-gradient-to-t from-background via-background/90 to-transparent px-4 pb-3 pt-8">
        <Link href={bare ? "/texts/new" : "/learn"} className="btn btn-primary btn-big pointer-events-auto mx-auto flex min-h-18 max-w-[30rem] flex-col gap-0 text-xl">
          {bare ? <span className="flex items-center gap-2"><Plus className="size-7" strokeWidth={3} /> {t("texts.add")}</span> : <><span className="flex items-center gap-2"><Play className="size-6 fill-current" /> {t("start")}</span><NextUp next={next} /></>}
        </Link>
      </div>
    </>
  );
}

function TargetName() {
  const { langs } = useApp();
  return <span lang={langs.targetCode}>{langs.targetNative}</span>;
}

/** How far each stop is to the side, in rem: the path winds down the screen. */
const WINDING = [0, 3.2, 4.6, 3.2, 0, -3.2, -4.6, -3.2];
const shift = (i: number) => ({ transform: `translateX(${WINDING[i % WINDING.length]}rem)` });

/** The parts of the path, each under its name. */
const PARTS: Record<Stop["part"], { icon: LucideIcon; name: Key }> = {
  basics: { icon: MessageCircle, name: "path.basics" },
  stories: { icon: BookOpen, name: "path.stories" },
  mine: { icon: Clapperboard, name: "nav.mine" },
};

function Path({ stops, at, onError }: { stops: Stop[]; at: number; onError: (m: string) => void }) {
  const { langs, saveProfile } = useApp();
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

  const skip = () => void saveProfile({ path_start: afterStop(stops, at) }).catch((e) => onError(errText(e)));

  return (
    <ol className="flex flex-col items-center gap-5 pb-24 pt-6">
      {stops.map((stop, i) => {
        const done = isDone(stop.progress);
        const now = i === at;
        const before = stops[i - 1];
        const newPart = before?.part !== stop.part;
        const newLevel = stop.level > 0 && (newPart || before.level !== stop.level);
        const { icon: Icon, name } = PARTS[stop.part];
        return (
          <li key={stop.id} ref={now ? here : undefined} className="flex w-full flex-col items-center">
            {(newPart || newLevel) && (
              <div className="mb-6 mt-2 flex w-full items-center gap-3 font-extrabold text-muted">
                <span className="h-0.5 flex-1 bg-border" />
                {newPart && <h2 className="flex items-center gap-2"><Icon className="size-5" aria-hidden /> {t(name)}</h2>}
                {newLevel && <span role="img" aria-label={t("level", { n: stop.level })}><Level n={stop.level} /></span>}
                <span className="h-0.5 flex-1 bg-border" />
              </div>
            )}
            <button onClick={() => open(stop)} disabled={!!opening} aria-current={now ? "step" : undefined}
              className={`flex w-40 flex-col items-center gap-1.5 ${opening === stop.id ? "animate-pulse" : ""}`}
              style={shift(i)}>
              <StopFace stop={stop} state={done ? "done" : now ? "now" : i < at || at < 0 || stop.part === "mine" ? "open" : "later"} />
              <span lang={langs.targetCode} className={`text-center text-sm font-extrabold leading-tight ${now ? "text-base" : done ? "" : "text-muted"}`}>{stop.title}</span>
              {now && <span className="text-center text-sm leading-tight text-muted">{stop.titles[langs.baseCode] ?? stop.titles.en}</span>}
            </button>
            {now && <button className="btn btn-ghost mt-1 text-sm text-muted" style={shift(i)} onClick={skip}><SkipForward className="size-5" /> {t("skip")}</button>}
          </li>
        );
      })}
      {/* It never ends: from here on, the texts are yours. */}
      <li ref={at < 0 ? here : undefined} style={shift(stops.length)}>
        <Link href="/texts/new" className="flex w-40 flex-col items-center gap-1.5">
          <span className={`flex items-center justify-center rounded-full border-4 border-dashed border-accent bg-accent-soft text-accent ${at < 0 ? "size-32 animate-bob" : "size-24"}`}><Plus className="size-12" strokeWidth={3} /></span>
          <span className="text-center text-sm font-extrabold leading-tight">{t("path.yours")}</span>
        </Link>
      </li>
    </ol>
  );
}

/** Done: whole ring and a tick. Now: bigger and moving. Later: grey. */
function StopFace({ stop, state }: { stop: Stop; state: "done" | "now" | "open" | "later" }) {
  const size = state === "now" ? "size-32" : "size-24";
  return (
    <span className={`relative block ${size} ${state === "now" ? "animate-bob" : ""}`}>
      <StepRing progress={stop.progress} />
      <span className={`absolute inset-[11%] overflow-hidden rounded-full border-b-4 border-black/10 bg-accent-soft ${state === "later" ? "opacity-45 grayscale" : ""}`}>
        {stop.cover_path ? (
          <MediaImage lazy path={stop.cover_path} alt="" className="h-full w-full rounded-none bg-white" />
        ) : (
          <span aria-hidden className={`flex h-full w-full items-center justify-center ${state === "now" ? "text-5xl" : "text-4xl"}`}>{stop.emoji}</span>
        )}
      </span>
      {state === "done" && (
        <span className={`absolute -end-1 bottom-0 flex size-9 items-center justify-center rounded-full border-4 border-background text-surface ${stop.progress.whole.recite ? "bg-recite" : "bg-accent"}`}>
          {stop.progress.whole.recite ? <Star className="size-4 fill-current" /> : <Check className="size-5" strokeWidth={4} />}
        </span>
      )}
      {state === "now" && (
        <span className="absolute -end-1 bottom-0 flex size-11 items-center justify-center rounded-full border-4 border-background bg-accent text-on-accent"><Play className="size-5 fill-current" /></span>
      )}
    </span>
  );
}
