"use client";

import { Check, Ear, Lightbulb, Mic, MicOff, RotateCcw, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { Read } from "@/components/Read";
import { DiffView, ErrorNote, errText, useRecorder } from "@/components/ui";
import { earOf } from "@/lib/ai";
import { accuracyOf, tokenize, wordDiff, type DiffToken } from "@/lib/diff";
import { judgeSaid, toneOf } from "@/lib/heard";
import { useT } from "@/lib/i18n";
import { textDir, whisperCode } from "@/lib/languages";
import { hintOf, judgeWriting, specialLetters } from "@/lib/lesson";
import { audioExt } from "@/lib/media";
import { getApiKey, transcribe } from "@/lib/openrouter";
import { playUrl } from "@/lib/sound";
import { hasSound } from "@/lib/texts";
import { Answer, Ask, Cue, Footer, Meaning, Speakers, Target, type ExerciseProps } from "./parts";

/** Write what you hear. */
export function Write({ sentences, s, player, onNext }: ExerciseProps) {
  const t = useT();
  const { langs } = useApp();
  const sentence = sentences[s];
  const letters = useMemo(() => specialLetters(sentences), [sentences]);
  const box = useRef<HTMLTextAreaElement>(null);
  const [answer, setAnswer] = useState("");
  const [hint, setHint] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof judgeWriting> | null>(null);
  const { play } = player;
  useEffect(() => void play(s).catch(() => {}), [play, s]);

  function type(letter: string) {
    const b = box.current;
    if (!b) return;
    const at = b.selectionStart;
    setAnswer(answer.slice(0, at) + letter + answer.slice(b.selectionEnd));
    b.focus();
    requestAnimationFrame(() => b.setSelectionRange(at + letter.length, at + letter.length));
  }
  function check() {
    setResult(judgeWriting(sentence.content, answer, langs.targetCode, sentence.reading));
    box.current?.blur();
    void play(s).catch(() => {});
  }

  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-5 py-4">
        <Ask label={hasSound(sentence) ? "ask.write" : "ask.howToWrite"} />
        <div className="flex items-center justify-center gap-4">
          {/* The picture centres itself: in its own box, the group stays together. */}
          <div className="shrink-0"><Cue sentence={sentence} size="small" /></div>
          <Speakers s={s} sentences={sentences} player={player} />
        </div>
        {sentence.translation && <Meaning>{sentence.translation}</Meaning>}
        <textarea
          ref={box} rows={2} enterKeyHint="done" aria-label={t("ask.write")}
          className="input resize-none text-xl font-bold"
          lang={langs.targetCode} dir={textDir(langs.targetCode)} autoCorrect="off" autoCapitalize="off" autoComplete="off" spellCheck={false}
          value={answer} disabled={!!result}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.stopPropagation();
            if (answer.trim()) check();
          }}
        />
        {!result && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {/* Keeps the keyboard open: the box never loses the focus. */}
            {letters.map((l) => (
              <button key={l} lang={langs.targetCode} className="btn min-w-11 px-3 text-xl" onPointerDown={(e) => e.preventDefault()} onClick={() => type(l)}>{l}</button>
            ))}
            <button className={`btn btn-icon ${hint ? "text-accent" : ""}`} onClick={() => setHint(true)} aria-label={t("hint")}><Lightbulb className="size-6" /></button>
          </div>
        )}
        {hint && !result && <p lang={langs.targetCode} className="text-center font-mono text-lg tracking-widest text-muted">{hintOf(sentence.content)}</p>}
      </div>
      {!result ? (
        <Footer label="check" onClick={check} disabled={!answer.trim()} />
      ) : (
        <Footer tone={result} onClick={() => onNext(result !== "wrong")}
          note={result === "right" ? <Answer sentence={sentence} /> : <DiffView tokens={wordDiff(sentence.content, answer, langs.targetCode).tokens} />} />
      )}
    </>
  );
}

/**
 * Say it out loud. With a key, the recording is transcribed and compared;
 * without one you hear yourself next to the original, and you decide.
 */
export function Say({ sentences, s, player, onNext, onMute }: ExerciseProps & { onMute: () => void }) {
  const t = useT();
  const { settings, langs } = useApp();
  const sentence = sentences[s];
  const rec = useRecorder();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [heard, setHeard] = useState<{ tokens: DiffToken[]; accuracy: number; said?: string } | null>(null);
  const { play } = player;
  useEffect(() => void play(s).catch(() => {}), [play, s]);

  const { blob } = rec;
  /** Coming back to this card must not listen to the same recording again. */
  const judged = useRef<Blob | null>(null);
  useEffect(() => {
    if (!blob || judged.current === blob) return;
    let alive = true;
    const url = URL.createObjectURL(blob);
    void (async () => {
      setErr(null);
      setHeard(null);
      if (getApiKey()) {
        setBusy(true);
        try {
          const said = await transcribe(settings.models.stt, blob, `say.${audioExt(blob)}`, { language: whisperCode(langs.targetCode) });
          const verdict = await judgeSaid(said.text, [sentence], langs.targetCode, earOf(settings.models.chat, langs));
          if (alive) setHeard({ ...verdict, said: said.text.trim() });
        } catch (e) {
          if (alive) setErr(errText(e));
        }
        if (!alive) return;
        judged.current = blob;
        setBusy(false);
      } else {
        await playUrl(() => url).catch(() => {});
        if (!alive) return;
        judged.current = blob;
        await play(s).catch(() => {});
      }
    })();
    return () => {
      alive = false;
      URL.revokeObjectURL(url);
    };
  }, [blob, langs, play, s, sentence, settings.models]);

  const tone = heard ? toneOf(heard) : undefined;
  const good = tone === "right";
  const tries = blob && !rec.recording && !busy;
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-5 py-4">
        <Ask label="ask.say" />
        <Cue sentence={sentence} size="small" />
        <Target><Read {...sentence} /></Target>
        {sentence.translation && <Meaning>{sentence.translation}</Meaning>}
        <Speakers s={s} sentences={sentences} player={player} />
        <button
          onClick={() => {
            if (rec.recording) return rec.stop();
            player.stop();
            void rec.start();
          }}
          disabled={busy}
          aria-label={t(rec.recording ? "stop" : "record")}
          className={`mx-auto flex size-24 items-center justify-center rounded-full border-b-8 text-white transition active:translate-y-1 ${rec.recording ? "animate-pulse border-red-800 bg-danger" : "border-black/25 bg-produce"} ${busy ? "animate-pulse" : ""}`}
        >
          {rec.recording ? <Square className="size-10 fill-current" /> : <Mic className="size-12" />}
        </button>
        <ErrorNote message={rec.error ?? err} />
      </div>
      {tries && heard ? (
        <Footer tone={tone} note={good ? (
          <>
            <Read {...sentence} />
            {/* The ear is never quite sure: it says what it heard. */}
            {heard.accuracy < 1 && heard.said && <p className="flex items-center gap-1.5 text-sm text-muted"><Ear className="size-4 shrink-0" aria-hidden /> <span lang={langs.targetCode}>{heard.said}</span></p>}
          </>
        ) : (
          <DiffView tokens={heard.tokens} onAccept={(tokens) => setHeard({ tokens, accuracy: accuracyOf(tokens) })} />
        )} onClick={() => onNext(good)}>
          {!good && (
            <div className="grid grid-cols-2 gap-3">
              <button className="btn btn-big" onClick={rec.reset}><RotateCcw className="size-5" /> {t("again")}</button>
              {/* The one listening is not always right. */}
              <button className="btn btn-big" onClick={() => setHeard({ tokens: tokenize(sentence.content, langs.targetCode).map((word) => ({ word, status: "ok" })), accuracy: 1 })}><Check className="size-5" strokeWidth={3} /> {t("saidIt")}</button>
            </div>
          )}
        </Footer>
      ) : tries ? (
        <Footer>
          <div className="grid grid-cols-2 gap-3">
            <button className="btn btn-big" onClick={rec.reset}><RotateCcw className="size-6" /> {t("again")}</button>
            <button className="btn btn-primary btn-big" onClick={() => onNext(true)}><Check className="size-6" /> {t("good")}</button>
          </div>
        </Footer>
      ) : (
        <Footer>
          <button className="btn btn-ghost w-full" onClick={onMute} disabled={rec.recording}><MicOff className="size-5" /> {t("cantSpeak")}</button>
        </Footer>
      )}
    </>
  );
}
