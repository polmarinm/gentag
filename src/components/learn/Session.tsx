"use client";

import { LogOut, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { Activity, useCallback, useEffect, useRef, useState } from "react";
import { SyncNotice, useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
import { ErrorNote, errText, Loading, Sheet } from "@/components/ui";
import { loadGame, type Game } from "@/lib/game";
import { useT } from "@/lib/i18n";
import { cache } from "@/lib/cache";
import { EXTRA_STEPS } from "@/lib/lesson";
import { movedTo, pathQuery, type Stop } from "@/lib/path";
import { planSession, type Block, type Want } from "@/lib/session";
import { completeStep, isComplete } from "@/lib/texts";
import { track } from "@/lib/track";
import { SessionTop, StillScreen } from "./parts";
import ReviewBlock from "./ReviewBlock";
import StepBlock from "./StepBlock";
import Summary, { type More } from "./Summary";

/** The game as it was on Today is the one before this session. */
const SEEN_MS = 10 * 60_000;

/**
 * One sitting: some cards or one step of a text, never both, and how it went.
 * `home` is where it was started, and where closing it takes you.
 */
export default function Session({ want, home, onAgain }: { want: Want; home: string; onAgain: (done: Block["kind"], more: More | null) => void }) {
  const t = useT();
  const router = useRouter();
  const { userId, settings, langs, profile, saveProfile } = useApp();
  /** undefined = still finding out; null = there is nothing to do. */
  const [block, setBlock] = useState<Block | null | undefined>(undefined);
  const [over, setOver] = useState(false);
  const [part, setPart] = useState({ at: 0, total: 0, reached: 0 });
  /** How many were right the first time. Only a step has one. */
  const [score, setScore] = useState<number | null>(null);
  /** How the game was going when it started, to tell what the session brings. */
  const [before, setBefore] = useState<Game | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    setErr(null);
    planSession(want, { userId, settings, langs, pathStart: profile.path_start })
      .then((b) => {
        setBlock(b);
        track("session_start", { what: b?.kind === "step" ? b.step : (b?.kind ?? "nothing"), cards: b?.kind === "review" ? b.cards.length : 0 });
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
    loadGame(profile, SEEN_MS).then(setBefore, () => {});
  }, [load, profile]);

  const progress = useCallback((at: number, total: number, reached: number) => setPart({ at, total, reached }), []);
  const cardsDone = useCallback(() => setOver(true), []);
  const stepDone = useCallback((result: number) => {
    // Going over it again changes nothing: it is already saved.
    if (block?.kind === "step" && score === null) {
      const { step, lesson, text } = block;
      // Asked before it counts as done. Practising by kind of exercise is no way to choose a lesson.
      const jump = !EXTRA_STEPS.some((s) => s === step) && home !== "/practice" ? movedTo(cache.getQueryData<Stop[]>(pathQuery(langs).queryKey) ?? [], profile.path_start, text.id) : null;
      if (isComplete(step, result)) completeStep(text.id, step, result, lesson);
      // The step is safe whatever happens; without a connection only the path stays where it was.
      if (jump !== null) void saveProfile({ path_start: jump }).catch(() => {});
      track("step_done", { step, score: result, text: text.catalog_text_id ?? "own" });
      setScore(result);
    }
    setOver(true);
  }, [block, score, home, langs, profile.path_start, saveProfile]);

  function close() {
    // Cards are saved one by one and listening remembers the place: only the
    // exercises of a step would have to start again.
    if (block?.kind === "step" && block.step !== "listen" && part.reached > 1 && score === null) return setLeaving(true);
    leave();
  }
  function leave() {
    track("session_leave", { block: block?.kind === "step" ? block.step : "review", done: part.reached, total: part.total });
    router.replace(home);
  }

  if (err) return <div className="flex min-h-dvh flex-col justify-end gap-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"><ErrorNote message={err} onRetry={load} /><button className="btn btn-big" onClick={() => router.replace(home)}>{t("back")}</button></div>;
  if (block === undefined) return <Loading />;

  const finished = over || !block;
  return (
    <StillScreen>
      <SyncNotice inside />
      {block && (
        <Activity mode={finished ? "hidden" : "visible"}>
          <SessionTop look={STEP_LOOK[block.kind === "step" ? block.step : "review"]} share={part.total ? Math.min(1, (part.at + 1) / part.total) : 0} onClose={close} />
          {block.kind === "review" ? (
            <ReviewBlock cards={block.cards} onProgress={progress} onDone={cardsDone} />
          ) : (
            <StepBlock block={block} onProgress={progress} onDone={stepDone} />
          )}
        </Activity>
      )}
      {finished && (
        <Summary before={before} score={block?.kind === "step" && block.step !== "listen" ? score : null} empty={!block} home={home} from={block?.kind === "step" && want.text ? block : null}
          onBack={block ? () => setOver(false) : null} after={block?.kind === "review" ? "review" : undefined} onAgain={(more) => onAgain(block?.kind ?? "step", more)} />
      )}
      {leaving && (
        <Sheet onClose={() => setLeaving(false)} plain>
          <div className="space-y-3 text-center">
            <p className="text-xl font-black">{t("leave.ask")}</p>
            <button className="btn btn-primary btn-big" onClick={() => setLeaving(false)}><Play className="size-6 fill-current" /> {t("leave.stay")}</button>
            <button className="btn btn-ghost btn-big text-danger" onClick={leave}><LogOut className="size-5" /> {t("leave.go")}</button>
          </div>
        </Sheet>
      )}
    </StillScreen>
  );
}
