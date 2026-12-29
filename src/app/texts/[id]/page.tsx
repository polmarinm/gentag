"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Clapperboard, EllipsisVertical, Layers, ListChecks, Pencil, Play, RotateCcw, Route, Star, Text as TextIcon, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { STEP_LOOK, StepRing } from "@/components/steps";
import Credits from "@/components/text/Credits";
import EditText from "@/components/text/EditText";
import ReadListen from "@/components/text/ReadListen";
import type { TextProps } from "@/components/text/props";
import ScenePasses from "@/components/text/ScenePasses";
import Words from "@/components/text/Words";
import { ErrorNote, errText, Loading, Sheet, Switch, TopBar } from "@/components/ui";
import { cache, keys, optimistic, patchText, stale } from "@/lib/cache";
import { useT } from "@/lib/i18n";
import { itemsQuery } from "@/lib/items";
import { CORE_STEPS, EXTRA_STEPS } from "@/lib/lesson";
import { removeMedia } from "@/lib/media";
import { notify } from "@/lib/notice";
import { complete, nextTurn, putInPath, stepsIn, type Mine, type Stop } from "@/lib/path";
import { getReady } from "@/lib/ready";
import { supabase, must } from "@/lib/supabase";
import { isRecording, stepsQuery, textQuery } from "@/lib/texts";
import type { Progress, TextRow, TextStep, TextWithSentences } from "@/lib/types";

/** What the list or the path already knew of it, while the rest arrives. */
const known = (id: string): Pick<Stop, "title" | "progress"> | undefined =>
  cache.getQueryData<Mine[]>(keys.own)?.find((x) => x.id === id) ??
  cache.getQueriesData<Stop[]>({ queryKey: keys.path }).flatMap(([, stops]) => stops ?? []).find((s) => s.textId === id);
const NOT_BEGUN: Progress = { whole: {}, lessons: [] };

/** One text: how far you are, one button to go on, what it says and its cards. What is yours is put right here. */
export default function TextPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { userId, settings, langs } = useApp();
  const { data: text, error, refetch } = useQuery(textQuery(id));
  const { data: progress = known(id)?.progress ?? NOT_BEGUN } = useQuery(stepsQuery(id));
  const { data: items } = useQuery(itemsQuery(id));
  const [cards, setCards] = useState(false);
  const [open, setOpen] = useState<"menu" | "edit" | "scene" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loaded = !!text;
  useEffect(() => {
    const now = cache.getQueryData<TextWithSentences>(keys.text(id));
    if (loaded && now) void getReady(now, { userId, settings, langs });
  }, [loaded, id, userId, settings, langs]);

  const update = useCallback<TextProps["update"]>((fields) => void patchText(id, (x) => ({ ...x, ...(typeof fields === "function" ? fields(x) : fields) })), [id]);
  const patch = useCallback((fields: Partial<TextRow>) => optimistic([keys.text(id)], () => update(fields), async () => void must(await supabase.from("texts").update(fields).eq("id", id))), [id, update]);

  function remove(text: TextWithSentences) {
    if (!confirm(t("text.deleteAsk", { title: text.title }))) return;
    router.replace(text.catalog_text_id ? "/" : "/texts");
    const gone = <S extends { id: string; own?: true }>(all: S[] | undefined) => all?.filter((s) => s.id !== id);
    optimistic([keys.own, keys.path, keys.queue], () => {
      cache.setQueryData<Mine[]>(keys.own, gone);
      cache.setQueriesData<Stop[]>({ queryKey: keys.path }, (all) => gone(all)?.map((s) => (s.textId === id ? { ...s, textId: null, progress: NOT_BEGUN } : s)));
    }, async () => {
      const cards = must(await supabase.from("items").select("audio_path, audio_path_2, image_path, mnemonic_image_path").eq("text_id", id));
      must(await supabase.from("texts").delete().eq("id", id));
      for (const queryKey of [["copy"], keys.text(id), keys.steps(id), keys.items(id)]) cache.removeQueries({ queryKey });
      await removeMedia([
        text.media_path,
        ...text.sentences.flatMap((s) => [s.audio_path, s.audio_path_2, s.image_path]),
        ...(cards ?? []).flatMap((i) => [i.audio_path, i.audio_path_2, i.image_path, i.mnemonic_image_path]),
      ]).catch(() => {});
    }).catch((e) => notify(errText(e)));
  }

  function setInPath(yes: boolean) {
    setErr(null);
    optimistic([keys.text(id)], () => update({ path_position: yes ? 1 : null }), () => putInPath(id, yes)).catch((e) => { setErr(errText(e)); setOpen(null); });
  }

  const menu = <button className="btn btn-corner px-0" onClick={() => setOpen("menu")} disabled={!text} aria-label={t("more")}><EllipsisVertical className="size-7" /></button>;
  const back = text && !text.catalog_text_id ? "/texts" : "/";
  return (
    <div className="space-y-5">
      <TopBar title={text?.title ?? known(id)?.title ?? ""} back={back} action={menu} main={<GoOn id={id} progress={progress} />} />
      <ErrorNote message={err ?? (!text && error ? errText(error) : null)} onRetry={text ? undefined : () => void refetch()} />

      {progress.lessons.length > 0 && <Lessons id={id} progress={progress} />}
      <section>
        {progress.lessons.length > 0 && <h2 className="label">{t("text.whole")}</h2>}
        <StepsRow id={id} progress={progress} />
      </section>
      {!text ? !error && <Loading /> : (
        <>
          <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl bg-border/60 p-1">
            {([[false, TextIcon, "text.text", null], [true, Layers, "nav.cards", items?.length]] as const).map(([which, Icon, name, n]) => (
              <button key={name} role="tab" aria-selected={cards === which} onClick={() => setCards(which)}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl font-extrabold ${cards === which ? "bg-surface shadow-sm" : "text-muted"}`}>
                <Icon className={`size-5 ${cards === which ? "text-accent" : ""}`} aria-hidden /> {t(name)} {!!n && <span className="text-sm text-muted">{n}</span>}
              </button>
            ))}
          </div>
          {cards ? <Words text={text} /> : <ReadListen text={text} update={update} patch={patch} />}
          {text.catalog_text_id && <Credits id={text.catalog_text_id} />}
        </>
      )}

      {open && text && (
        <Sheet onClose={() => setOpen(null)}>
          {open === "menu" && (
            <div className="grid grid-cols-1 gap-2">
              {text.source_type === "video" && <button className="btn btn-big justify-start" onClick={() => setOpen("scene")}><Clapperboard className="size-6 text-listen" /> {t("text.scene")}</button>}
              {isRecording(text) && <Link href={`/texts/${id}/check`} className="btn btn-big justify-start"><ListChecks className="size-6" /> {t("clip.check")}</Link>}
              {!text.catalog_text_id && <button className="btn btn-big justify-start" onClick={() => setOpen("edit")}><Pencil className="size-6" /> {t("edit")}</button>}
              {!text.catalog_text_id && <Switch on={text.path_position !== null} icon={Route} label={t("path.add")} onChange={setInPath} />}
              <button className="btn btn-big btn-danger justify-start" onClick={() => remove(text)}><Trash2 className="size-6" /> {t("delete")}</button>
            </div>
          )}
          {open === "scene" && <ScenePasses text={text} update={update} />}
          {open === "edit" && <EditText text={text} onSaved={(saved) => { stale(keys.own, keys.path); void getReady(saved, { userId, settings, langs }); }} onClose={() => setOpen(null)} />}
        </Sheet>
      )}
    </div>
  );
}

const learn = (id: string, step?: string, lesson?: number) => `/learn?text=${id}${lesson ? `&lesson=${lesson}` : ""}${step ? `&step=${step}` : ""}&from=/texts/${id}`;

/**
 * What a long text of yours is cut into. The ones made so far open with a tap, and so
 * does the next one, for whoever wants to jump ahead. The rest don't exist yet: they
 * will be made with what you know by then.
 */
function Lessons({ id, progress }: { id: string; progress: Progress }) {
  const t = useT();
  const { lessons } = progress;
  const now = nextTurn(progress)?.lesson;
  const begun = lessons.findLastIndex((l) => Object.keys(l.steps).length > 0);
  const open = Math.max(begun + 1, lessons.findIndex((l) => l.n === now));
  const here = useRef<HTMLLIElement>(null);
  // Only its own row moves: the page stays where it is.
  useEffect(() => {
    const [li, row] = [here.current, here.current?.parentElement];
    if (li && row) row.scrollLeft = li.offsetLeft - row.offsetLeft - (row.clientWidth - li.clientWidth) / 2;
  }, [now, lessons.length]);
  return (
    <section>
      <h2 className="label">{t("lessons")}</h2>
      <p className="mb-2 text-sm text-muted">{t("lessons.how")}</p>
      <ol className="-mx-4 flex gap-3 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
        {lessons.map((l, i) => {
          const { n } = l;
          const steps = stepsIn(progress, l);
          const done = complete(steps);
          const face = (
            <span className={`relative flex size-14 items-center justify-center rounded-full text-xl font-black ${n === now ? "outline-3 outline-offset-3 outline-accent" : ""} ${i > open ? "border-2 border-dashed border-muted/40 text-muted/60" : done ? "text-accent" : ""}`}>
              {i <= open && <StepRing progress={{ whole: steps, lessons: [] }} />}
              {done ? <Check className="size-6" strokeWidth={4} /> : i + 1}
            </span>
          );
          const name = `${t("lesson.n", { n: i + 1 })}${done ? `, ${t("done")}` : ""}`;
          return (
            <li key={n} ref={n === now ? here : undefined} className="shrink-0">
              {i > open ? <span role="img" aria-label={name}>{face}</span> : <Link href={learn(id, done ? "listen" : undefined, n)} aria-label={name} aria-current={n === now ? "step" : undefined}>{face}</Link>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The steps, lit as they are done. Tapping one does it again. Behind the line, the ones nobody asks for. */
function StepsRow({ id, progress }: { id: string; progress: Progress }) {
  const t = useT();
  const steps = progress.whole;
  const turn = nextTurn(progress);
  // With lessons, nothing is asked for here: it is for whoever wants all of it at once.
  const now = turn && !turn.lesson ? turn.step : null;
  const one = (step: TextStep, extra = false) => {
    const { icon: Icon, label, bg } = STEP_LOOK[step];
    const done = !!steps[step];
    const lit = done || step === now;
    return (
      <li key={step}>
        <Link href={learn(id, step)} aria-current={step === now ? "step" : undefined} className="flex flex-col items-center gap-1 py-1 text-center">
          <span className={`relative flex size-13 items-center justify-center rounded-full ${lit ? `text-white ${bg}` : extra ? "border-2 border-dashed border-muted/50 text-muted" : "bg-border text-muted"} ${step === now ? "outline-3 outline-offset-3 outline-accent" : ""}`}>
            <Icon className="size-7" />
            {done && <span className="absolute -bottom-1 -end-1 flex size-6 items-center justify-center rounded-full border-2 border-background bg-accent text-surface"><Check className="size-3.5" strokeWidth={5} aria-label={t("done")} /></span>}
          </span>
          <span className={`text-xs font-extrabold ${lit ? "" : "text-muted"}`}>{t(label)}</span>
        </Link>
      </li>
    );
  };
  return (
    <div className="flex items-start gap-2">
      <ol className="grid flex-3 grid-cols-3">{CORE_STEPS.map((step) => one(step))}</ol>
      <span className="mt-1 h-13 w-0.5 shrink-0 rounded-full bg-border" aria-hidden />
      <ul className="grid flex-2 grid-cols-2" aria-label={t("steps.extra")}>{EXTRA_STEPS.map((step) => one(step, true))}</ul>
    </div>
  );
}

/** One button, that always knows what comes next in this text. */
function GoOn({ id, progress }: { id: string; progress: Progress }) {
  const t = useT();
  const next = nextTurn(progress);
  const steps = progress.whole;
  const begun = !!steps.listen || progress.lessons.some((l) => l.steps.listen);
  const step = next?.step ?? (steps.recite ? "listen" : "recite");
  const { label, icon: Icon } = STEP_LOOK[step];
  const again = !next && !!steps.recite;
  return (
    <Link href={learn(id, next ? undefined : step)} className="btn btn-primary btn-big min-h-18 min-w-0 flex-1 flex-col gap-0 text-xl">
      <span className="flex items-center gap-2">
        {again ? <RotateCcw className="size-6" /> : next ? <Play className="size-6 fill-current" /> : <Star className="size-6 fill-current" />}
        {t(again ? "again" : begun ? "continue" : "start")}
      </span>
      <span className="flex h-5 items-center gap-1.5 text-sm font-bold"><Icon className="size-4" strokeWidth={2.6} aria-hidden /> {t(label)}{!!next?.lesson && <span> · {t("lesson.n", { n: next.at })}</span>}</span>
    </Link>
  );
}
