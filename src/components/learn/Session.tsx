"use client";

import { LogOut, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { Activity, useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
import { ErrorNote, errText, Loading, Sheet } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { loadGame, type Game } from "@/lib/game";
import { planSession, type Block, type Want } from "@/lib/session";
import { completeStep, isComplete } from "@/lib/texts";
import { track } from "@/lib/track";
import type { TextStep } from "@/lib/types";
import { SessionTop, type Top } from "./parts";
import ReviewBlock from "./ReviewBlock";
import StepBlock from "./StepBlock";
import Summary from "./Summary";

/**
 * One sitting: some cards, one step of a text, and how it went. `home` is where
 * it was started, and where closing it takes you.
 */
export default function Session({ want, home, onAgain }: { want: Want; home: string; onAgain: () => void }) {
  const t = useT();
  const router = useRouter();
  const { userId, settings, langs, profile } = useApp();
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [at, setAt] = useState(0);
  /** The furthest block opened. The ones before stay as they were, to go back to. */
  const [reached, setReached] = useState(0);
  const [part, setPart] = useState({ at: 0, total: 1, reached: 0 });
  const [scores, setScores] = useState<{ block: number; step: TextStep; score: number }[]>([]);
  /** How the game was going when it started, to tell what the session brings. */
  const [before, setBefore] = useState<Game | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    setErr(null);
    planSession(want, { userId, settings, langs, pathStart: profile.path_start })
      .then((b) => {
        setBlocks(b);
        track("session_start", { blocks: b.length, cards: b.flatMap((x) => (x.kind === "review" ? x.cards : [])).length });
      })
      .catch((e) => setErr(errText(e)));
  }, [want, userId, settings, langs, profile.path_start]);
  const loaded = useRef(false);
  useEffect(() => {
    // A profile that refreshes half-way must not reshuffle the session.
    if (loaded.current) return;
    loaded.current = true;
    load();
    // Without it there is only less to celebrate.
    loadGame().then(setBefore, () => {});
  }, [load]);

  const block = blocks?.[at];
  const finished = !!blocks && !block;
  const progress = useCallback((at: number, total: number, reached: number) => setPart({ at, total, reached }), []);
  const next = useCallback(() => {
    setAt(at + 1);
    setReached((r) => Math.max(r, at + 1));
  }, [at]);
  const previous = at > 0 && blocks?.length ? () => setAt(at - 1) : null;
  const stepDone = useCallback((score: number) => {
    // Going over it again changes nothing: it is already saved.
    if (block?.kind === "step" && !scores.some((s) => s.block === at)) {
      const { step, text } = block;
      if (isComplete(step, score)) completeStep(text.id, step, score);
      track("step_done", { step, score, text: text.catalog_text_id ?? "own" });
      setScores([...scores, { block: at, step, score }]);
    }
    next();
  }, [block, at, scores, next]);

  function close() {
    // Cards are saved one by one and listening remembers the place: only the
    // exercises of a step would have to start again.
    const loses = block?.kind === "step" && block.step !== "listen" && part.reached > 1 && !scores.some((s) => s.block === at);
    if (loses) return setLeaving(true);
    leave();
  }
  function leave() {
    track("session_leave", { block: block?.kind === "step" ? block.step : "review", done: part.reached, total: part.total });
    router.replace(home);
  }

  if (err) return <div className="flex min-h-dvh flex-col justify-center gap-4"><ErrorNote message={err} onRetry={load} /><button className="btn" onClick={() => router.replace(home)}>{t("back")}</button></div>;
  if (!blocks) return <Loading />;

  const top = (b: Block): Top => function SessionHeader(back) {
    const share = (at + part.at / Math.max(1, part.total)) / blocks.length;
    return <SessionTop look={STEP_LOOK[b.kind === "step" ? b.step : "review"]} share={share} onBack={back ?? previous} onClose={close} />;
  };
  return (
    <div className="flex min-h-dvh flex-col pt-[env(safe-area-inset-top)]">
      {blocks.slice(0, reached + 1).map((b, i) => (
        <Activity key={i} mode={i === at ? "visible" : "hidden"}>
          {b.kind === "review" ? (
            <ReviewBlock cards={b.cards} top={top(b)} onProgress={progress} onDone={next} />
          ) : (
            <StepBlock block={b} top={top(b)} onProgress={progress} onDone={stepDone} />
          )}
        </Activity>
      ))}
      {finished && <Summary before={before} scores={scores} empty={!blocks.length} home={home} onBack={previous} onAgain={onAgain} />}
      {leaving && (
        <Sheet onClose={() => setLeaving(false)}>
          <div className="space-y-3 text-center">
            <p className="text-xl font-black">{t("leave.ask")}</p>
            <button className="btn btn-primary btn-big" onClick={() => setLeaving(false)}><Play className="size-6 fill-current" /> {t("leave.stay")}</button>
            <button className="btn btn-ghost w-full text-danger" onClick={leave}><LogOut className="size-5" /> {t("leave.go")}</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
