"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { MediaImage } from "@/components/ui";
import { language } from "@/lib/languages";
import type { Exercise } from "@/lib/lesson";
import { hasSound } from "@/lib/texts";
import { Answer, Cue, Footer, Hear, isLetter, Meaning, Speakers, Stage, Target, type ExerciseProps } from "./parts";

const look = (state: "idle" | "right" | "wrong" | "out") =>
  ({
    idle: "",
    right: "border-accent bg-accent-soft",
    wrong: "border-danger bg-danger-soft animate-nudge",
    out: "opacity-40",
  })[state];

/** Hear it, or read what it means, and choose between a few. */
export default function Choose({ e, sentences, s, player, onNext }: ExerciseProps & { e: Extract<Exercise, { kind: "choose" }> }) {
  const { langs } = useApp();
  const [picked, setPicked] = useState<number | null>(null);
  const sentence = sentences[s];
  const letter = isLetter(sentence);
  const bySound = e.ask === "sound" && hasSound(sentence);
  const { play } = player;
  useEffect(() => {
    if (bySound) void play(s).catch(() => {});
  }, [bySound, play, s]);

  function choose(i: number) {
    if (picked !== null) return;
    setPicked(i);
    // Hearing it once more is part of the answer.
    void play(s).catch(() => {});
  }
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const i = e.options[Number(ev.key) - 1];
      if (i !== undefined) choose(i);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const state = (i: number) => (picked === null ? "idle" : i === s ? "right" : i === picked ? "wrong" : "out");
  return (
    <>
      <Stage ask={bySound ? "ask.hear" : e.ask === "meaning" ? (letter ? "ask.howToWrite" : "ask.howToSay") : letter ? "ask.sounds" : "ask.means"}>
        {bySound ? (
          <>
            {player.film && <Cue sentence={sentence} size="small" watch={{ s, player }} />}
            <Speakers s={s} sentences={sentences} player={player} big />
          </>
        ) : e.ask === "meaning" ? (
          <div className="space-y-3"><Cue sentence={sentence} size="small" /><Meaning big={letter}>{sentence.translation}</Meaning></div>
        ) : (
          <Target className={letter ? "text-8xl" : ""}>{sentence.content}</Target>
        )}
        {e.show === "picture" ? (
          <div className="mx-auto grid w-full max-w-[31dvh] grid-cols-2 gap-3">
            {e.options.map((i) => (
              <button key={i} onClick={() => choose(i)} aria-label={sentences[i].translation ?? ""}
                className={`btn aspect-square w-full overflow-hidden bg-white p-0 disabled:opacity-100 ${look(state(i))}`}>
                <MediaImage path={sentences[i].image_path} alt="" className="h-full w-full" />
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {e.options.map((i) => (
              <div key={i} className="flex gap-2">
                <button onClick={() => choose(i)} dir="auto" lang={e.show === "sentence" ? langs.targetCode : langs.baseCode}
                  className={`btn min-h-16 min-w-0 flex-1 [@media(max-height:700px)]:min-h-14 [@media(max-height:700px)]:leading-tight justify-start gap-3 py-2 text-start text-base ${look(state(i))}`}>
                  {e.show === "meaning" && sentences[i].emoji && <span aria-hidden className="text-3xl">{sentences[i].emoji}</span>}
                  <span className={`min-w-0 flex-1 ${letter || (e.show === "sentence" && language(langs.targetCode).reads) ? "text-2xl" : ""}`}>{e.show === "sentence" ? sentences[i].content : sentences[i].translation}</span>
                </button>
                {/* When the question is what you hear, hearing them would be the answer. */}
                {e.show === "sentence" && (!bySound || picked !== null) && <Hear s={i} sentences={sentences} player={player} />}
              </div>
            ))}
          </div>
        )}
      </Stage>
      <Footer tone={picked === null ? undefined : picked === s ? "right" : "wrong"} note={<Answer sentence={sentence} />}
        hear={<Hear s={s} sentences={sentences} player={player} />} disabled={picked === null} onClick={() => onNext(picked === s)} />
    </>
  );
}
