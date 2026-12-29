"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Flame, LogOut, Plus, Star, Target as Aim } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import NextUp from "@/components/NextUp";
import { useApp } from "@/components/AppShell";
import Cactus from "@/components/Cactus";
import { Confetti, Winnings } from "@/components/game";
import { Rings, RingsLegend } from "@/components/Rings";
import { cache, keys, stale } from "@/lib/cache";
import { chime } from "@/lib/chimes";
import { isFull, loadGame, newsSince, type Game } from "@/lib/game";
import { useT } from "@/lib/i18n";
import { nextTurn, pathQuery } from "@/lib/path";
import { prepareNext, whatNext, type Block, type Next } from "@/lib/session";
import { queueQuery } from "@/lib/srs";
import { outbox } from "@/lib/sync";
import { stepsQuery } from "@/lib/texts";
import { Arrow, Footer, Moves, Stage } from "./parts";

/** The text to go on with, and the lesson of it you are in: 0 when it is learned whole. */
export type More = { text: string; lesson: number };

/** How the day is going, what the session has won you, and one thing to do next. */
export default function Summary({ before, score, empty, home, from, after, onBack, onAgain }: {
  /** The game when the session started. */
  before: Game | null;
  /** How many were right the first time, from 0 to 1, if there was something to get right. */
  score: number | null;
  empty: boolean;
  /** Where the session was started. */
  home: string;
  /** What has been done, if it was started from a text: it goes on with it until it is finished. */
  from: Extract<Block, { kind: "step" }> | null;
  /** To the last card, in case it was a slip. */
  onBack: (() => void) | null;
  /** The words have just been done. */
  after?: "review";
  /** `more`: only if there is any of the text left. */
  onAgain: (more: More | null) => void;
}) {
  const t = useT();
  const router = useRouter();
  const { userId, profile, settings, langs } = useApp();
  const [game, setGame] = useState<Game | null>(null);
  const [seen, setSeen] = useState(false);
  const rung = useRef(false);
  useEffect(() => {
    let alive = true;
    // The minutes of this session may still be on their way.
    void Promise.race([outbox().flush(), new Promise((r) => setTimeout(r, 4000))])
      .then(() => {
        // What has just been learnt unlocks its words.
        stale(keys.queue, keys.known);
        void cache.prefetchQuery(queueQuery(settings));
        return loadGame(profile);
      })
      .then((g) => alive && setGame(g), () => {});
    return () => {
      alive = false;
    };
  }, [profile, settings]);

  // What comes next, already known and already on its way.
  const { data: stops } = useQuery(pathQuery(langs));
  const { data: queue } = useQuery({ ...queueQuery(settings), enabled: false });
  const { data: progress } = useQuery({ ...stepsQuery(from?.text.id ?? ""), enabled: false });
  const more = from && progress ? nextTurn(progress, from.lesson) : null;
  const next: Next | null = more && from ? { kind: "step", ...more, stop: { title: from.text.title } } : stops && queue ? whatNext(stops, queue, profile.path_start, { after }) : null;
  useEffect(() => {
    if (stops) void prepareNext(stops, { userId, settings, langs, pathStart: profile.path_start }).catch(() => {});
  }, [stops, userId, settings, langs, profile.path_start]);

  const news = before && game ? newsSince(before, game) : null;
  const won = !!news && (!!news.level || news.medals.length > 0);
  useEffect(() => {
    if (!game || empty || rung.current) return;
    rung.current = true;
    chime(won ? "level" : "done");
  }, [game, won, empty]);

  if (won && !seen)
    return (
      <>
        <Confetti />
        <Stage>
          <Cactus className="mx-auto size-28 animate-bob" mood="happy" />
          <Winnings level={news.level} medals={news.medals} />
        </Stage>
        <Footer onClick={() => setSeen(true)} />
      </>
    );

  // They grow from how they were to how they are.
  const shown = game ?? before;
  const enough = empty || (!!game && isFull(game.rings[0]));
  const streak = shown?.streak.current;
  const leave = () => router.replace(home);
  const go = () => onAgain(more && from ? { text: from.text.id, lesson: more.lesson } : null);
  return (
    <Moves value={{ back: onBack, skip: null }}>
      {news?.allRings && <Confetti />}
      <Stage>
        <Cactus className="mx-auto size-24 animate-bob [@media(max-height:700px)]:hidden" mood="happy" />
        <h1 className="text-center text-3xl font-black">{t(empty ? "summary.nothing" : enough ? "summary.today" : "summary.well")}</h1>
        {shown && <Rings rings={shown.rings} icons className="mx-auto size-[min(13rem,28dvh)]" />}
        {shown && <RingsLegend rings={shown.rings} />}
        <div className="flex min-h-8 flex-wrap items-center justify-center gap-x-6 gap-y-1">
          {!!streak && <Fact icon={<Flame className="size-7 fill-build text-build" />} value={String(streak)} label={t("streak", { n: streak })} />}
          {!!news?.points && <Fact icon={<Star className="size-7 fill-recite text-recite" />} value={`+${news.points}`} label={t("points", { n: news.points })} />}
          {score !== null && <Fact icon={<Aim className="size-7 text-understand" />} value={`${Math.round(score * 100)} %`} label={t("summary.first")} />}
        </div>
        {next && !empty && <p className="mx-auto flex max-w-full items-center gap-2 rounded-2xl bg-accent-soft px-4 py-2 font-extrabold"><span className="text-muted">{t("summary.next")}</span> <NextUp next={next} className="min-w-0 text-base!" /></p>}
      </Stage>
      {empty ? (
        <Footer label="done" onClick={leave} aside={<Arrow icon={Plus} label="texts.add" onClick={() => router.push("/texts/new")} />} />
      ) : enough ? (
        <Footer label="done" onClick={leave} aside={<Arrow icon={ArrowRight} label="summary.more" onClick={go} />} />
      ) : (
        <Footer onClick={go} aside={<Arrow icon={LogOut} label="summary.later" onClick={leave} />} />
      )}
    </Moves>
  );
}

function Fact({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-xl font-black tabular-nums" title={label}>
      {icon} {value} <span className="sr-only">{label}</span>
    </span>
  );
}
