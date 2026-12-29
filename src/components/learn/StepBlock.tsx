"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, useEffect, useMemo, useState } from "react";
import { keys, optimistic, patchText } from "@/lib/cache";
import { renewLine } from "@/lib/ready";
import { useApp } from "@/components/AppShell";
import { useSentencePlayer } from "@/components/text/useSentencePlayer";
import { buildStep, type Exercise } from "@/lib/lesson";
import { mediaUrl } from "@/lib/media";
import { savedPlace, savePlace } from "@/lib/place";
import { usePractice } from "@/lib/practice";
import type { Block } from "@/lib/session";
import { prepare } from "@/lib/sound";
import { editLine, isComplete, textQuery, withLine } from "@/lib/texts";
import type { PracticeKind, TextStep } from "@/lib/types";
import { takesOf } from "@/lib/voices";
import { Gap, Order } from "./Build";
import Choose from "./Choose";
import Meet from "./Meet";
import { Moves, type ExerciseProps } from "./parts";
import Recall from "./Recall";
import Write from "./Write";

const KIND: Record<TextStep, PracticeKind> = { listen: "listen", understand: "understand", build: "build", produce: "dictation", recite: "recite" };
/** What went wrong comes back at the end, but not for ever. */
const MAX_TRIES = 3;

/** `id` follows an exercise wherever it moves, so that going back finds it as you left it. */
type Turn = { id: string; e: Exercise; tries: number };

/**
 * One step of a text: its exercises one after the other. The ones already done
 * stay as they were, with their answer, and going back to look changes nothing.
 */
export default function StepBlock({ block, onProgress, onDone }: {
  block: Extract<Block, { kind: "step" }>;
  /** Where you are, and how far you have been. */
  onProgress: (at: number, total: number, reached: number) => void;
  /** `score`: how many were right the first time, from 0 to 1. */
  onDone: (score: number) => void;
}) {
  const { step, text, items } = block;
  // Voices and translations that arrive meanwhile show as they come. The lines are always the ones it started with.
  const { data: now } = useQuery({ ...textQuery(text.id), enabled: false });
  const sentences = useMemo(() => text.sentences.map((s) => now?.sentences.find((x) => x.id === s.id) ?? s), [text, now]);
  const practice = usePractice(KIND[step], text.id);
  const { userId, settings, langs } = useApp();
  const { voices } = settings;
  const player = useSentencePlayer(sentences, text.media_path, { voices, film: text.source_type === "video", onPlaying: practice.handsFree });
  const [[plan, start]] = useState((): [Turn[], number] => {
    const all = buildStep(step, sentences, langs.targetCode).map((e, i) => ({ id: `${i}`, e, tries: 0 }));
    if (step !== "listen") return [all, 0];
    const left = savedPlace(text.id, all.length);
    return [[...all.filter((_, i) => !left.includes(i)), ...left.map((i) => all[i])], all.length - left.length];
  });
  const [turns, setTurns] = useState(plan);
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

  // The clip on its way before the first tap.
  useEffect(() => void (text.media_path && mediaUrl(text.media_path).catch(() => {})), [text.media_path]);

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

  const keepPlace = (list: Turn[], from: number) => step === "listen" && savePlace(text.id, list.slice(from).map((x) => x.e.s));

  /** Not now: it goes last. */
  function skip() {
    player.stop();
    const next = [...turns.slice(0, at), ...turns.slice(at + 1), turns[at]];
    keepPlace(next, at);
    setTurns(next);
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
    keepPlace(next, at + 1);
    setTurns(next);
    setFirstTry(tally);
    setReached(at + 1);
    if (at + 1 >= next.length) finish(tally);
  }

  async function fix(s: number, content: string) {
    player.stop();
    const { id } = sentences[s];
    // Seen at once; what it means and how it sounds follow as they come, and nobody waits for them.
    await optimistic([keys.text(text.id)], () => patchText(text.id, (x) => ({ ...x, sentences: withLine(x.sentences, id, content) })), async () => {
      const saved = await editLine(text, id, content, langs.targetCode);
      void renewLine(saved.sentences.find((x) => x.id === id), { userId, settings, langs });
    });
  }

  function exercise({ e }: Turn) {
    const props: ExerciseProps = { text: now ?? text, sentences, items, player, s: e.s, onNext: answered, onFix: text.catalog_text_id ? undefined : (content) => fix(e.s, content) };
    switch (e.kind) {
      case "meet": return <Meet {...props} />;
      case "choose": return <Choose e={e} {...props} />;
      case "order":
      case "spell": return <Order e={e} {...props} />;
      case "gap": return <Gap e={e} {...props} />;
      case "write": return <Write {...props} />;
      case "recall": return <Recall {...props} />;
    }
  }
  return (
    <Moves value={{ back: at > 0 ? back : null, skip: at === reached && at < turns.length - 1 ? skip : null }}>
      {turns.slice(first, Math.max(reached, at) + 1).map((turn) => (
        <Activity key={turn.id} mode={turn === turns[at] ? "visible" : "hidden"}>{exercise(turn)}</Activity>
      ))}
    </Moves>
  );
}
