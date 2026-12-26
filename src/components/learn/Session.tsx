"use client";

import { LogOut, Play, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
import { ErrorNote, errText, Loading, Sheet } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { planSession, type Block, type Want } from "@/lib/session";
import { completeStep } from "@/lib/texts";
import { track } from "@/lib/track";
import type { TextStep } from "@/lib/types";
import ReviewBlock from "./ReviewBlock";
import StepBlock from "./StepBlock";
import Summary from "./Summary";

/** By heart means by heart: with less than this it is worth another go. */
const BY_HEART = 0.9;

/** One sitting: some cards, one step of a text, and how it went. */
export default function Session({ want, onAgain }: { want: Want; onAgain: () => void }) {
  const t = useT();
  const router = useRouter();
  const { userId, settings, langs, profile } = useApp();
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [at, setAt] = useState(0);
  const [part, setPart] = useState({ done: 0, total: 1 });
  const [scores, setScores] = useState<{ step: TextStep; score: number }[]>([]);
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
  }, [load]);

  const block = blocks?.[at];
  const finished = !!blocks && !block;
  const progress = useCallback((done: number, total: number) => setPart({ done, total }), []);
  const next = useCallback(() => {
    setPart({ done: 0, total: 1 });
    setAt((n) => n + 1);
  }, []);
  const stepDone = useCallback((score: number) => {
    if (block?.kind !== "step") return;
    const { step, text } = block;
    if (step !== "recite" || score >= BY_HEART) completeStep(text.id, step, score);
    track("step_done", { step, score, text: text.catalog_text_id ?? "own" });
    setScores((s) => [...s, { step, score }]);
    next();
  }, [block, next]);

  function close() {
    // Cards are saved one by one and listening remembers the place: only the
    // exercises of a step would have to start again.
    const loses = block?.kind === "step" && block.step !== "listen" && part.done > 1;
    if (loses) return setLeaving(true);
    leave();
  }
  function leave() {
    track("session_leave", { block: block?.kind === "step" ? block.step : "review", done: part.done, total: part.total });
    router.push("/");
  }

  if (err) return <div className="flex min-h-dvh flex-col justify-center gap-4"><ErrorNote message={err} onRetry={load} /><button className="btn" onClick={() => router.push("/")}>{t("back")}</button></div>;
  if (!blocks) return <Loading />;
  if (finished) return <Summary scores={scores} empty={!blocks.length} onAgain={onAgain} />;

  const look = STEP_LOOK[block!.kind === "step" ? block!.step : "review"];
  const share = (at + part.done / Math.max(1, part.total)) / blocks.length;
  return (
    <div className="flex min-h-dvh flex-col pt-[env(safe-area-inset-top)]">
      <header className="flex h-14 items-center gap-3">
        <button className="btn btn-ghost btn-icon -ms-2" onClick={close} aria-label={t("close")}><X className="size-7" strokeWidth={2.6} /></button>
        <div role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} className="h-4 flex-1 overflow-hidden rounded-full bg-border">
          <div className={`h-full rounded-full transition-[width] duration-500 ${look.bg}`} style={{ width: `${Math.max(4, share * 100)}%` }} />
        </div>
        <span title={t(look.label)} className={look.color}><look.icon className="size-7" strokeWidth={2.6} aria-label={t(look.label)} /></span>
      </header>
      {block!.kind === "review" ? (
        <ReviewBlock key={at} cards={block!.cards} onProgress={progress} onDone={next} />
      ) : (
        <StepBlock key={at} block={block!} onProgress={progress} onDone={stepDone} />
      )}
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
