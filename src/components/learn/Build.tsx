"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { textDir } from "@/lib/languages";
import { orderIsRight, type Exercise } from "@/lib/lesson";
import { Answer, Ask, Cue, Footer, Meaning, Speakers, Target, type ExerciseProps } from "./parts";

/** Put the words of what you hear in order. */
export function Order({ e, sentences, s, player, onNext }: ExerciseProps & { e: Extract<Exercise, { kind: "order" }> }) {
  const { langs } = useApp();
  const sentence = sentences[s];
  /** Positions in `tiles`, in the order they were tapped: a word can appear twice. */
  const [line, setLine] = useState<number[]>([]);
  const [checked, setChecked] = useState<boolean | null>(null);
  const { play } = player;
  useEffect(() => void play(s).catch(() => {}), [play, s]);
  const tile = "btn min-h-12 px-3.5 text-lg";

  function check() {
    setChecked(orderIsRight(sentence.content, line.map((i) => e.tiles[i])));
    void play(s).catch(() => {});
  }

  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-6 py-4">
        <Ask label="ask.order" />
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
                {e.tiles[i]}
              </button>
            ))}
          </div>
          <div className="flex min-h-28 flex-wrap content-start justify-center gap-2">
            {e.tiles.map((text, i) => (
              <button key={i} className={`${tile} ${line.includes(i) ? "invisible" : ""}`} disabled={checked !== null} onClick={() => setLine((l) => [...l, i])}>
                {text}
              </button>
            ))}
          </div>
        </div>
      </div>
      {checked === null ? (
        <Footer label="check" onClick={check} disabled={line.length < e.tiles.length} />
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
  const words = sentence.content.split(/\s+/).filter(Boolean);
  const right = words[e.at].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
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
          {words.slice(0, e.at).join(" ")}{e.at > 0 && " "}{before}
          <span className={`inline-block min-w-20 rounded-lg border-b-4 px-2 ${picked === null ? "border-border text-transparent" : picked === right ? "border-accent text-accent" : "border-danger text-danger"}`}>
            {picked === null ? "?" : right}
          </span>
          {after}{" "}{words.slice(e.at + 1).join(" ")}
        </Target>
        {sentence.translation && <Meaning>{sentence.translation}</Meaning>}
        <div className="grid gap-3" lang={langs.targetCode} dir={textDir(langs.targetCode)}>
          {e.options.map((o) => (
            <button key={o} onClick={() => choose(o)}
              className={`btn min-h-14 w-full text-lg ${picked === null ? "" : o === right ? "border-accent bg-accent-soft" : o === picked ? "animate-nudge border-danger bg-danger-soft" : "opacity-40"}`}>
              {o}
            </button>
          ))}
        </div>
      </div>
      {picked !== null && <Footer tone={picked === right ? "right" : "wrong"} note={<Answer sentence={sentence} />} onClick={() => onNext(picked === right)} />}
    </>
  );
}
