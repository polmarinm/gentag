"use client";

import { Play, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Level } from "@/components/steps";
import { ErrorNote, errText, Loading, MediaImage } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { textDir, type Langs } from "@/lib/languages";
import { loadPath, type Stop } from "@/lib/path";
import { answered, nextQuestion, rungAt, rungsOf, startAt, type Candidate, type Progress, type Question, type Rung } from "@/lib/placement";
import { playClip, stopSound } from "@/lib/sound";
import { supabase, must } from "@/lib/supabase";
import type { Sentence } from "@/lib/types";
import { nextTake, takesOf } from "@/lib/voices";

type Line = Candidate & Pick<Sentence, "audio_path" | "audio_path_2">;

async function sentencesOf({ texts }: Rung, langs: Langs): Promise<Line[]> {
  const rows = must(
    await supabase
      .from("catalog_sentences")
      .select("id, content, translations, audio_path, audio_path_2")
      .in("text_id", texts)
      .limit(400),
  ) as unknown as (Omit<Line, "meaning"> & { translations: Record<string, string> })[];
  return rows.flatMap(({ translations, ...r }) => {
    const meaning = translations[langs.baseCode] ?? translations.en;
    return meaning ? [{ ...r, meaning }] : [];
  });
}

/** Read it, hear it, choose what it means. Without saying how it went: nobody is being marked. */
export default function PlacementTest({ from, langs, onDone }: { from: number; langs: Langs; onDone: (level: number, start: number) => void }) {
  const t = useT();
  const [path, setPath] = useState<{ stops: Stop[]; rungs: Rung[] } | null>(null);
  const [turn, setTurn] = useState<{ progress: Progress; question: Question<Line> } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** The stretch of the path that is yours. */
  const [found, setFound] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const lines = useRef(new Map<number, Promise<Line[]>>());
  const used = useRef(new Set<string>());

  const linesOf = (at: number, rungs: Rung[]) => {
    const known = lines.current.get(at);
    if (known) return known;
    const loading = sentencesOf(rungs[at], langs);
    lines.current.set(at, loading);
    loading.catch(() => lines.current.delete(at));
    return loading;
  };

  /** Without `progress`, the first one. */
  async function ask(progress?: Progress) {
    setErr(null);
    try {
      const stops = path?.stops ?? (await loadPath(langs)).filter((s) => s.part !== "mine");
      const rungs = path?.rungs ?? rungsOf(stops);
      setPath({ stops, rungs });
      progress ??= startAt(rungAt(rungs, from));
      const question = nextQuestion(await linesOf(progress.at, rungs), used.current);
      // Nothing left to ask there: this is as far as we can tell.
      if (!question) return setFound(progress.at);
      used.current.add(question.sentence.id);
      setPicked(null);
      setTurn({ progress, question });
      const take = nextTake(takesOf(question.sentence, "both"));
      if (take) void playClip(take.path).catch(() => {});
    } catch (e) {
      setErr(errText(e));
    }
  }

  const begin = useRef(ask);
  useEffect(() => {
    void begin.current();
    return stopSound;
  }, []);

  function answer(meaning: string | null) {
    if (!turn || !path || picked !== null) return;
    setPicked(meaning ?? "");
    const next = answered(turn.progress, meaning === turn.question.sentence.meaning, path.rungs.length - 1);
    setTimeout(() => {
      if (next.done) setFound(next.at);
      else void ask(next.progress);
    }, 350);
  }

  if (found !== null && path) {
    const { level, start } = path.rungs[found];
    const stop = path.stops.find((s) => s.position >= start);
    return (
      <>
        <div className="flex flex-1 animate-pop flex-col items-center justify-center gap-5 text-center">
          <Level n={level} className="size-9" />
          {stop && (
            <span className="block size-44 overflow-hidden rounded-full border-b-8 border-black/10 bg-accent-soft">
              {stop.cover_path ? <MediaImage path={stop.cover_path} alt="" className="h-full w-full rounded-none bg-white" /> : <span aria-hidden className="flex h-full items-center justify-center text-7xl">{stop.emoji}</span>}
            </span>
          )}
          <h1 className="text-2xl font-black">{t("test.result")}</h1>
          {stop && <p lang={langs.targetCode} className="text-xl font-extrabold text-muted">{stop.title}</p>}
        </div>
        <div className="space-y-2">
          <button className="btn btn-primary btn-big" onClick={() => onDone(level, start)}><Play className="size-6 fill-current" /> {t("continue")}</button>
          {start > 0 && <button className="btn btn-ghost w-full" onClick={() => onDone(level, 0)}>{t("test.fromStart")}</button>}
        </div>
      </>
    );
  }
  if (err) return <ErrorNote message={err} onRetry={() => void ask(turn?.progress)} />;
  if (!turn || !path) return <Loading />;

  const { sentence, options } = turn.question;
  return (
    <>
      <div className="flex justify-center"><Level n={path.rungs[turn.progress.at].level} className="size-6" /></div>
      <div key={sentence.id} className="flex flex-1 flex-col justify-center gap-6 py-2">
        <h1 className="text-center text-xl font-black">{t("ask.means")}</h1>
        <div className="flex flex-col items-center gap-4">
          <p lang={langs.targetCode} dir={textDir(langs.targetCode)} className="text-center text-2xl font-black leading-tight">{sentence.content}</p>
          {sentence.audio_path && (
            <button className="btn btn-primary h-14 w-14 px-0" aria-label={t("listen")}
              onClick={() => { const take = nextTake(takesOf(sentence, "both")); if (take) void playClip(take.path).catch(() => {}); }}>
              <Volume2 className="size-7" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2">
          {options.map((o) => (
            <button key={o} lang={langs.baseCode} dir="auto" onClick={() => answer(o)} className={`btn min-h-14 w-full justify-start py-2 text-start text-base ${picked === o ? "border-accent bg-accent-soft" : ""}`}>{o}</button>
          ))}
        </div>
      </div>
      <button className="btn btn-ghost btn-big" onClick={() => answer(null)}>{t("test.dontKnow")}</button>
    </>
  );
}
