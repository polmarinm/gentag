"use client";

import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppShell";
import { Over, useAid } from "@/components/Read";
import { textDir } from "@/lib/languages";
import { orderIsRight, spellIsRight, type Exercise } from "@/lib/lesson";
import { bare, helpByWord, wordsIn } from "@/lib/reading";
import { hasSound } from "@/lib/texts";
import type { Sentence } from "@/lib/types";
import { glueOf, lettersOf } from "@/lib/words";
import { Answer, Ask, Cue, Footer, Meaning, Speakers, Target, type ExerciseProps } from "./parts";

/** How each word is read, which comes from the sentences where it is. */
function useHelp(sentences: Sentence[]): Map<string, string> {
  const { langs } = useApp();
  const [aid] = useAid();
  return useMemo(() => helpByWord(sentences, langs.targetCode, aid), [sentences, langs.targetCode, aid]);
}

function Word({ children, help }: { children: string; help: Map<string, string> }) {
  return <Over over={help.get(bare(children)) ?? null}>{children}</Over>;
}

/** Tap what you hear in order: its words or, when spelling, its letters among a few that don't belong. */
export function Order({ e, sentences, s, player, onNext }: ExerciseProps & { e: Extract<Exercise, { kind: "order" | "spell" }> }) {
  const { langs } = useApp();
  const sentence = sentences[s];
  /** Positions in `tiles`, in the order they were tapped: a word can appear twice. */
  const [line, setLine] = useState<number[]>([]);
  const [checked, setChecked] = useState<boolean | null>(null);
  const { play } = player;
  useEffect(() => void play(s).catch(() => {}), [play, s]);
  const help = useHelp(sentences);
  const spelling = e.kind === "spell";
  const face = (i: number) => (spelling ? e.tiles[i] : <Word help={help}>{e.tiles[i]}</Word>);
  const tile = spelling ? "btn min-h-14 min-w-14 px-3 text-2xl" : "btn min-h-12 px-3.5 text-lg";
  const needed = spelling ? lettersOf(sentence.content).length : e.tiles.length;

  function check() {
    const tapped = line.map((i) => e.tiles[i]);
    setChecked(spelling ? spellIsRight(sentence.content, tapped) : orderIsRight(sentence, tapped, langs.targetCode));
    void play(s).catch(() => {});
  }

  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-6 py-4">
        <Ask label={!spelling ? "ask.order" : hasSound(sentence) ? "ask.write" : "ask.howToWrite"} />
        <div className="flex items-center justify-center gap-4">
          <div className="shrink-0"><Cue sentence={sentence} size="small" /></div>
          <Speakers s={s} sentences={sentences} player={player} />
        </div>
        {sentence.translation && <Meaning>{sentence.translation}</Meaning>}
        <div lang={langs.targetCode} dir={textDir(langs.targetCode)} className="space-y-5">
          <div className="flex min-h-16 flex-wrap content-start items-center gap-2 border-b-4 border-dotted border-border pb-3">
            {line.map((i) => (
              <button key={i} disabled={checked !== null} onClick={() => setLine((l) => l.filter((x) => x !== i))}
                className={`${tile} animate-pop disabled:opacity-100 ${checked === null ? "" : checked ? "border-accent bg-accent-soft" : "border-danger bg-danger-soft"}`}>
                {face(i)}
              </button>
            ))}
          </div>
          <div className="flex min-h-28 flex-wrap content-start justify-center gap-2">
            {e.tiles.map((_, i) => (
              <button key={i} className={`${tile} ${line.includes(i) ? "invisible" : ""}`} disabled={checked !== null || line.length >= needed} onClick={() => setLine((l) => [...l, i])}>
                {face(i)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {checked === null ? (
        <Footer label="check" onClick={check} disabled={line.length < needed} />
      ) : (
        <Footer tone={checked ? "right" : "wrong"} note={<Answer sentence={sentence} />} onClick={() => onNext(checked)} />
      )}
    </>
  );
}

/** Which word is missing? */
export function Gap({ e, sentences, s, player, onNext }: ExerciseProps & { e: Extract<Exercise, { kind: "gap" }> }) {
  const { langs } = useApp();
  const sentence = sentences[s];
  const help = useHelp(sentences);
  const words = wordsIn(sentence, langs.targetCode);
  const glue = glueOf(langs.targetCode);
  const right = bare(words[e.at]);
  const several = (list: string[]) => list.map((w, i) => <span key={i}>{i > 0 && glue}<Word help={help}>{w}</Word></span>);
  const [before, after] = words[e.at].split(right);
  const [picked, setPicked] = useState<string | null>(null);

  function choose(o: string) {
    if (picked !== null) return;
    setPicked(o);
    void player.play(s).catch(() => {});
  }
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-6 py-4">
        <Ask label="ask.gap" />
        <Cue sentence={sentence} size="small" />
        <Target>
          {several(words.slice(0, e.at))}{e.at > 0 && glue}{before}
          <span className={`inline-block min-w-20 rounded-lg border-b-4 px-2 ${picked === null ? "border-border text-transparent" : picked === right ? "border-accent text-accent" : "border-danger text-danger"}`}>
            {picked === null ? "?" : right}
          </span>
          {after}{glue}{several(words.slice(e.at + 1))}
        </Target>
        {sentence.translation && <Meaning>{sentence.translation}</Meaning>}
        <div className="grid grid-cols-1 gap-3" lang={langs.targetCode} dir={textDir(langs.targetCode)}>
          {e.options.map((o) => (
            <button key={o} onClick={() => choose(o)}
              className={`btn min-h-14 w-full text-lg ${picked === null ? "" : o === right ? "border-accent bg-accent-soft" : o === picked ? "animate-nudge border-danger bg-danger-soft" : "opacity-40"}`}>
              <Word help={help}>{o}</Word>
            </button>
          ))}
        </div>
      </div>
      {picked !== null && <Footer tone={picked === right ? "right" : "wrong"} note={<Answer sentence={sentence} />} onClick={() => onNext(picked === right)} />}
    </>
  );
}
