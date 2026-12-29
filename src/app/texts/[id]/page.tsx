"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Clapperboard, EllipsisVertical, Layers, ListChecks, Pencil, Play, RotateCcw, Route, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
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
import { joinPath, nextStep, type Mine, type Steps, type Stop } from "@/lib/path";
import { getReady } from "@/lib/ready";
import { supabase, must } from "@/lib/supabase";
import { isRecording, stepsQuery, textQuery } from "@/lib/texts";
import type { TextRow, TextStep, TextWithSentences } from "@/lib/types";

/** What the list or the path already knew of it, while the rest arrives. */
const knownTitle = (id: string) =>
  cache.getQueryData<Mine[]>(keys.own)?.find((x) => x.id === id)?.title ??
  cache.getQueriesData<Stop[]>({ queryKey: keys.path }).flatMap(([, stops]) => stops ?? []).find((s) => s.textId === id)?.title ?? "";

/** One text: how far you are, one button to go on, and what it says. */
export default function TextPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { userId, settings, langs, profile } = useApp();
  const { data: text, error, refetch } = useQuery(textQuery(id));
  const { data: steps = {} } = useQuery(stepsQuery(id));
  const { data: items } = useQuery(itemsQuery(id));
  const [words, setWords] = useState(false);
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
      cache.setQueriesData<Stop[]>({ queryKey: keys.path }, (all) => gone(all)?.map((s) => (s.textId === id ? { ...s, textId: null, steps: {} } : s)));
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
    const save = yes
      // Where exactly comes from the path; that it is in it shows now.
      ? optimistic([keys.text(id)], () => update({ path_position: 0 }), () => joinPath(id, langs, profile.path_start))
      : patch({ path_position: null }).then(() => stale(keys.path));
    save.catch((e) => { setErr(errText(e)); setOpen(null); });
  }

  const menu = <button className="btn btn-corner px-0" onClick={() => setOpen("menu")} disabled={!text} aria-label={t("more")}><EllipsisVertical className="size-7" /></button>;
  const back = text && !text.catalog_text_id ? "/texts" : "/";
  return (
    <div className="space-y-5">
      <TopBar title={text?.title ?? knownTitle(id)} back={back} action={menu} main={<GoOn id={id} steps={steps} />} />
      <ErrorNote message={err ?? (!text && error ? errText(error) : null)} onRetry={text ? undefined : () => void refetch()} />

      <StepsRow id={id} steps={steps} />
      {!text ? !error && <Loading /> : (
        <>
          <ReadListen text={text} update={update} patch={patch} />
          <section className="panel p-0">
            <button className="flex min-h-14 w-full items-center gap-3 px-4 text-start font-extrabold" onClick={() => setWords(!words)} aria-expanded={words}>
              <Layers className="size-6 text-accent" /> <span className="flex-1">{t("text.words")}</span>
              {!!items?.length && <span className="text-muted">{items.length}</span>}
              <ChevronDown className={`size-5 text-muted transition ${words ? "rotate-180" : ""}`} />
            </button>
            {words && <div className="px-3 pb-3"><Words text={text} /></div>}
          </section>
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

const learn = (id: string, step?: string) => `/learn?text=${id}${step ? `&step=${step}` : ""}&from=/texts/${id}`;

/** The steps, lit as they are done. Tapping one does it again. Behind the line, the ones nobody asks for. */
function StepsRow({ id, steps }: { id: string; steps: Steps }) {
  const t = useT();
  const now = nextStep(steps);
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
function GoOn({ id, steps }: { id: string; steps: Steps }) {
  const t = useT();
  const next = nextStep(steps);
  const step = next ?? (steps.recite ? "listen" : "recite");
  const { label, icon: Icon } = STEP_LOOK[step];
  const again = !next && !!steps.recite;
  return (
    <Link href={learn(id, next ? undefined : step)} className="btn btn-primary btn-big min-h-18 min-w-0 flex-1 flex-col gap-0 text-xl">
      <span className="flex items-center gap-2">
        {again ? <RotateCcw className="size-6" /> : next ? <Play className="size-6 fill-current" /> : <Star className="size-6 fill-current" />}
        {t(again ? "again" : steps.listen ? "continue" : "start")}
      </span>
      <span className="flex h-5 items-center gap-1.5 text-sm font-bold"><Icon className="size-4" strokeWidth={2.6} aria-hidden /> {t(label)}</span>
    </Link>
  );
}
