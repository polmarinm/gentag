"use client";

import { useCallback, useEffect, useState } from "react";
import { useSentencePlayer } from "@/components/text/useSentencePlayer";
import { buildStep, type Exercise } from "@/lib/lesson";
import { usePractice } from "@/lib/practice";
import type { Block } from "@/lib/session";
import { prepare } from "@/lib/sound";
import type { PracticeKind, TextStep } from "@/lib/types";
import { Gap, Order } from "./Build";
import Choose from "./Choose";
import Meet from "./Meet";
import type { ExerciseProps } from "./parts";
import { Say, Write } from "./Produce";
import Recall from "./Recall";

const KIND: Record<TextStep, PracticeKind> = { listen: "listen", understand: "understand", build: "build", produce: "dictation", recite: "recite" };
/** What went wrong comes back at the end, but not for ever. */
const MAX_TRIES = 3;

type Turn = { e: Exercise; tries: number };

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

/** One step of a text: its exercises one after the other. */
export default function StepBlock({ block, onProgress, onDone }: {
  block: Extract<Block, { kind: "step" }>;
  onProgress: (done: number, total: number) => void;
  /** `score`: how many were right the first time, from 0 to 1. */
  onDone: (score: number) => void;
}) {
  const { step, text, items } = block;
  const { sentences } = text;
  const practice = usePractice(KIND[step], text.id);
  const player = useSentencePlayer(sentences, text.media_path, { onPlaying: practice.handsFree });
  const [turns, setTurns] = useState<Turn[]>(() => buildStep(step, sentences).map((e) => ({ e, tries: 0 })));
  const [at, setAt] = useState(() => (step === "listen" ? savedPlace(text.id, sentences.length) : 0));
  const [firstTry, setFirstTry] = useState<{ right: number; of: number }>({ right: 0, of: 0 });

  useEffect(() => onProgress(at, turns.length), [at, turns.length, onProgress]);
  useEffect(() => {
    prepare(turns.slice(at, at + 3).map(({ e }) => sentences[e.s].audio_path));
  }, [at, turns, sentences]);

  function go(next: Turn[], tally: { right: number; of: number }) {
    player.stop();
    practice.note(tally);
    if (step === "listen") savePlace(text.id, at + 1 < next.length ? at + 1 : 0);
    if (at + 1 >= next.length) return onDone(tally.of ? tally.right / tally.of : 1);
    setTurns(next);
    setFirstTry(tally);
    setAt(at + 1);
  }

  function answered(right: boolean) {
    const { e, tries } = turns[at];
    const tally = tries ? firstTry : { right: firstTry.right + (right ? 1 : 0), of: firstTry.of + 1 };
    go(right || tries + 1 >= MAX_TRIES ? turns : [...turns, { e, tries: tries + 1 }], tally);
  }

  /** Can't speak now: what was left to say goes away, and this one with it. */
  const mute = useCallback(() => {
    player.stop();
    const rest = turns.filter((t, i) => i < at || t.e.kind !== "say");
    if (at >= rest.length) return onDone(firstTry.of ? firstTry.right / firstTry.of : 1);
    setTurns(rest);
  }, [player, turns, at, onDone, firstTry]);

  const { e } = turns[at];
  const props: ExerciseProps = { sentences, items, player, s: e.s, onNext: answered };
  const key = `${at}.${turns.length}`;
  switch (e.kind) {
    case "meet": return <Meet key={key} {...props} />;
    case "choose": return <Choose key={key} e={e} {...props} />;
    case "order": return <Order key={key} e={e} {...props} />;
    case "gap": return <Gap key={key} e={e} {...props} />;
    case "write": return <Write key={key} {...props} />;
    case "say": return <Say key={key} {...props} onMute={mute} />;
    case "recall": return <Recall key={key} {...props} />;
  }
}
