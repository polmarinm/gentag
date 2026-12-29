"use client";

import { Lightbulb } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { DiffView, NATIVE } from "@/components/ui";
import NoMeaning from "@/components/text/NoMeaning";
import { wordDiff } from "@/lib/diff";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { hintOf, judgeWriting } from "@/lib/lesson";
import { hasSound } from "@/lib/texts";
import { Answer, CueAndSound, Footer, Hear, Meaning, Stage, type ExerciseProps } from "./parts";

/** Write what you hear. */
export default function Write({ text, sentences, s, player, onNext }: ExerciseProps) {
  const t = useT();
  const { langs } = useApp();
  const sentence = sentences[s];
  const box = useRef<HTMLTextAreaElement>(null);
  const [answer, setAnswer] = useState("");
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof judgeWriting> | null>(null);
  const { play } = player;
  useEffect(() => void play(s).catch(() => {}), [play, s]);

  function check() {
    setResult(judgeWriting(sentence.content, answer, langs.targetCode, sentence.reading));
    box.current?.blur();
    void play(s).catch(() => {});
  }

  return (
    <>
      <Stage ask={hasSound(sentence) ? "ask.write" : "ask.howToWrite"}>
        <CueAndSound s={s} sentences={sentences} player={player} />
        <div className="flex items-center gap-2">
          <span className="w-11 shrink-0" />
          <div className="flex min-w-0 flex-1 justify-center">{sentence.translation ? <Meaning>{sentence.translation}</Meaning> : <NoMeaning text={text} />}</div>
          <button className={`btn btn-ghost size-11 shrink-0 px-0 ${hint ? "text-accent" : ""} ${result ? "invisible" : ""}`} onPointerDown={(e) => e.preventDefault()} onClick={() => setHint(true)} aria-label={t("hint")}><Lightbulb className="size-6" /></button>
        </div>
        {hint && !result && <p lang={langs.targetCode} className="text-center font-mono text-lg tracking-widest text-muted">{hintOf(sentence.content)}</p>}
        <textarea
          ref={box} rows={2} enterKeyHint="done" aria-label={t("ask.write")} {...NATIVE}
          className="input resize-none text-xl font-bold"
          lang={langs.targetCode} dir={textDir(langs.targetCode)}
          value={answer} disabled={!!result}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.stopPropagation();
            if (answer.trim()) check();
          }}
        />
      </Stage>
      {!result ? (
        <Footer label="check" onClick={check} disabled={!answer.trim()} />
      ) : (
        <Footer tone={result} onClick={() => onNext(result !== "wrong")} hear={<Hear s={s} sentences={sentences} player={player} />}
          note={result === "right" ? <Answer sentence={sentence} /> : <DiffView tokens={wordDiff(sentence.content, answer, langs.targetCode).tokens} />} />
      )}
    </>
  );
}
