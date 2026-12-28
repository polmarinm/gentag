"use client";

import { ArrowRight, Flame, LogOut, Plus, Star, Target as Aim } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import Cactus from "@/components/Cactus";
import { Confetti, Winnings } from "@/components/game";
import { Rings, RingsLegend } from "@/components/Rings";
import { chime } from "@/lib/chimes";
import { isFull, loadGame, newsSince, type Game } from "@/lib/game";
import { useT } from "@/lib/i18n";
import { outbox } from "@/lib/sync";
import { Arrow, Footer, Moves, Stage } from "./parts";

/** How the day is going, what the session has won you, and one thing to do next. */
export default function Summary({ before, score, empty, home, onBack, onAgain }: {
  /** The game when the session started. */
  before: Game | null;
  /** How many were right the first time, from 0 to 1, if there was something to get right. */
  score: number | null;
  empty: boolean;
  /** Where the session was started. */
  home: string;
  /** To the last card, in case it was a slip. */
  onBack: (() => void) | null;
  onAgain: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const { profile } = useApp();
  const [game, setGame] = useState<Game | null>(null);
  const [seen, setSeen] = useState(false);
  const rung = useRef(false);
  useEffect(() => {
    let alive = true;
    // The minutes of this session may still be on their way.
    void Promise.race([outbox().flush(), new Promise((r) => setTimeout(r, 4000))])
      .then(() => loadGame(profile))
      .then((g) => alive && setGame(g), () => {});
    return () => {
      alive = false;
    };
  }, [profile]);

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
      </Stage>
      {empty ? (
        <Footer label="done" onClick={leave} aside={<Arrow icon={Plus} label="texts.add" onClick={() => router.push("/texts/new")} />} />
      ) : enough ? (
        <Footer label="done" onClick={leave} aside={<Arrow icon={ArrowRight} label="summary.more" onClick={onAgain} />} />
      ) : (
        <Footer onClick={onAgain} aside={<Arrow icon={LogOut} label="summary.later" onClick={leave} />} />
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
