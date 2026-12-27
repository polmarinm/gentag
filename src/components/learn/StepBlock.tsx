"use client";

import { Activity, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { useSentencePlayer } from "@/components/text/useSentencePlayer";
import { buildStep, type Exercise } from "@/lib/lesson";
import { usePractice } from "@/lib/practice";
import type { Block } from "@/lib/session";
import { prepare } from "@/lib/sound";
import { isComplete } from "@/lib/texts";
import type { PracticeKind, TextStep } from "@/lib/types";
import { takesOf } from "@/lib/voices";
import { Gap, Order } from "./Build";
import Choose from "./Choose";
import Meet from "./Meet";
import type { ExerciseProps, Top } from "./parts";
import { Say, Write } from "./Produce";
import Recall from "./Recall";

const KIND: Record<TextStep, PracticeKind> = { listen: "listen", understand: "understand", build: "build", produce: "dictation", recite: "recite" };
/** What went wrong comes back at the end, but not for ever. */
const MAX_TRIES = 3;

/** `id` follows an exercise wherever it moves, so that going back finds it as you left it. */
type Turn = { id: string; e: Exercise; tries: number };

/** Where you were in a long story, so that leaving half-way costs nothing. */
const placeKey = (textId: string) => `gentag.place.${textId}`;
function savedPlace(textId: string, length: number): number {
  try {
    const n = Number(localStorage.getItem(placeKey(textId)));
    return n > 0 && n < length ? n : 0;
  } catch {
    return 0;
  }
}
function savePlace(textId: string, n: number) {
  try {
    if (n) localStorage.setItem(placeKey(textId), String(n));
    else localStorage.removeItem(placeKey(textId));
  } catch {}
}

/**
 * One step of a text: its exercises one after the other. The ones already done
 * stay as they were, with their answer, and going back to look changes nothing.
 */
export default function StepBlock({ block, top, onProgress, onDone }: {
  block: Extract<Block, { kind: "step" }>;
  top: Top;
  /** Where you are, and how far you have been. */
  onProgress: (at: number, total: number, reached: number) => void;
  /** `score`: how many were right the first time, from 0 to 1. */
  onDone: (score: number) => void;
}) {
  const { step, text, items, late } = block;
  const [sentences, setSentences] = useState(text.sentences);
  useEffect(() => late?.((voiced) => setSentences((all) => all.map((s) => (s.id === voiced.id ? voiced : s)))), [late]);
  const practice = usePractice(KIND[step], text.id);
  const { settings: { voices }, langs } = useApp();
  const player = useSentencePlayer(sentences, text.media_path, { voices, onPlaying: practice.handsFree });
  const [turns, setTurns] = useState<Turn[]>(() => buildStep(step, sentences, langs.targetCode).map((e, i) => ({ id: `${i}`, e, tries: 0 })));
  const [start] = useState(() => (step === "listen" ? savedPlace(text.id, sentences.length) : 0));
  /** The first one not done yet: all of them, when the step is over. */
  const [reached, setReached] = useState(start);
  const [place, setPlace] = useState(start);
  /** The earliest one seen: a story you left half-way can also be read backwards. */
  const [first, setFirst] = useState(start);
  const [firstTry, setFirstTry] = useState<{ right: number; of: number }>({ right: 0, of: 0 });
  const at = Math.min(place, turns.length - 1);

  useEffect(() => onProgress(at, turns.length, reached), [at, turns.length, reached, onProgress]);
  useEffect(() => {
    prepare(turns.slice(at, at + 3).flatMap(({ e }) => takesOf(sentences[e.s], voices)));
  }, [at, turns, sentences, voices]);

  const score = ({ right, of }: typeof firstTry) => (of ? right / of : 1);

  function finish(tally: typeof firstTry) {
    const result = score(tally);
    if (isComplete(step, result)) {
      practice.count("steps");
      // Listening has nothing to get wrong.
      if (step !== "listen" && result === 1 && tally.of) practice.count("perfect");
    }
    onDone(result);
  }

  function back() {
    player.stop();
    setPlace(at - 1);
    setFirst(Math.min(first, at - 1));
  }

  function answered(right: boolean) {
    player.stop();
    setPlace(at + 1);
    // Only looking again at something already done.
    if (at < reached) return at + 1 >= turns.length ? onDone(score(firstTry)) : undefined;
    const turn = turns[at];
    const tally = turn.tries ? firstTry : { right: firstTry.right + (right ? 1 : 0), of: firstTry.of + 1 };
    if (!turn.tries) {
      practice.count("of");
      if (right) practice.count("right");
    }
    const comesBack = !right && turn.tries + 1 < MAX_TRIES;
    const next = comesBack ? [...turns, { ...turn, id: `${turn.id}'`, tries: turn.tries + 1 }] : turns;
    if (step === "listen") savePlace(text.id, at + 1 < next.length ? at + 1 : 0);
    setTurns(next);
    setFirstTry(tally);
    setReached(at + 1);
    if (at + 1 >= next.length) finish(tally);
  }

  /** Can't speak now: what was left to say goes away, and this one with it. */
  function mute() {
    if (at < reached) return answered(true);
    player.stop();
    const rest = turns.filter((t, i) => i < at || t.e.kind !== "say");
    setTurns(rest);
    if (at < rest.length) return;
    setPlace(rest.length);
    setReached(rest.length);
    finish(firstTry);
  }

  function exercise({ e }: Turn) {
    const props: ExerciseProps = { sentences, items, player, s: e.s, onNext: answered };
    switch (e.kind) {
      case "meet": return <Meet {...props} />;
      case "choose": return <Choose e={e} {...props} />;
      case "order":
      case "spell": return <Order e={e} {...props} />;
      case "gap": return <Gap e={e} {...props} />;
      case "write": return <Write {...props} />;
      case "say": return <Say {...props} onMute={mute} />;
      case "recall": return <Recall {...props} />;
    }
  }
  return (
    <>
      {top(at > 0 ? back : null)}
      {turns.slice(first, Math.max(reached, at) + 1).map((turn) => (
        <Activity key={turn.id} mode={turn === turns[at] ? "visible" : "hidden"}>{exercise(turn)}</Activity>
      ))}
    </>
  );
}
