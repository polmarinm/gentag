"use client";

import { BookOpen, Check, ChevronRight, Clapperboard, EllipsisVertical, Layers, ListChecks, Mic, Pencil, Play, Route, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
import Chunks from "@/components/text/Chunks";
import Credits from "@/components/text/Credits";
import EditText from "@/components/text/EditText";
import ReadListen from "@/components/text/ReadListen";
import Recite from "@/components/text/Recite";
import type { TextProps } from "@/components/text/props";
import ScenePasses from "@/components/text/ScenePasses";
import { ErrorNote, errText, Loading, Sheet, Switch, TopBar } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { forget } from "@/lib/kept";
import { STEPS } from "@/lib/lesson";
import { removeMedia } from "@/lib/media";
import { joinPath, nextStep, withPending, type Steps } from "@/lib/path";
import { supabase, must } from "@/lib/supabase";
import { cardsDraft } from "@/lib/cards";
import { hasDraft } from "@/lib/drafts";
import { isRecording, loadText } from "@/lib/texts";
import type { TextRow, TextStep, TextWithSentences } from "@/lib/types";

type View = "text" | "cards" | "scene";

/** One text: its five steps, and below everything it says. */
export default function TextPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { langs, profile } = useApp();
  const [text, setText] = useState<TextWithSentences | null>(null);
  const [steps, setSteps] = useState<Steps>({});
  const [view, setView] = useState<View>("text");
  /** Suggested cards nobody has looked at yet. */
  const [waiting, setWaiting] = useState(() => hasDraft(cardsDraft(id)));
  const [open, setOpen] = useState<"menu" | "edit" | "recite" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [loaded, done] = await Promise.all([loadText(id), supabase.from("text_steps").select("step").eq("text_id", id)]);
      setText(loaded);
      setSteps(withPending(id, (must(done) as { step: TextStep }[]).map((s) => s.step)));
    } catch (e) {
      setErr(errText(e));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const update = useCallback<TextProps["update"]>((fields) => setText((x) => x && { ...x, ...(typeof fields === "function" ? fields(x) : fields) }), []);
  async function patch(fields: Partial<TextRow>) {
    must(await supabase.from("texts").update(fields).eq("id", id));
    update(fields);
  }

  async function remove() {
    if (!text || !confirm(t("text.deleteAsk", { title: text.title }))) return;
    try {
      const items = must(await supabase.from("items").select("audio_path, audio_path_2, image_path, mnemonic_image_path").eq("text_id", id));
      must(await supabase.from("texts").delete().eq("id", id));
      forget("texts");
      await removeMedia([
        text.media_path,
        ...text.sentences.flatMap((s) => [s.audio_path, s.audio_path_2, s.image_path]),
        ...(items ?? []).flatMap((i) => [i.audio_path, i.audio_path_2, i.image_path, i.mnemonic_image_path]),
      ]);
      router.replace("/texts");
    } catch (e) {
      setErr(errText(e));
      setOpen(null);
    }
  }

  async function setInPath(yes: boolean) {
    setErr(null);
    try {
      if (yes) update({ path_position: await joinPath(id, langs, profile.path_start) });
      else await patch({ path_position: null });
    } catch (e) {
      setErr(errText(e));
      setOpen(null);
    }
  }

  if (!text) return err ? <ErrorNote message={err} onRetry={load} /> : <Loading />;
  const next = nextStep(steps);
  const views: { id: View; icon: typeof Mic; label: Key }[] = [
    { id: "text", icon: BookOpen, label: "text.text" },
    ...(text.source_type === "video" ? [{ id: "scene" as const, icon: Clapperboard, label: "text.scene" as const }] : []),
    { id: "cards", icon: Layers, label: "text.cards" },
  ];

  return (
    <div className="space-y-5">
      <TopBar title={text.title} back="/texts" action={<button className="btn btn-corner px-0" onClick={() => setOpen("menu")} aria-label={t("more")}><EllipsisVertical className="size-7" /></button>} />
      <ErrorNote message={err} />

      <ol className="space-y-2">
        {STEPS.map((step) => {
          const { icon: Icon, label, bg } = STEP_LOOK[step];
          const now = step === next;
          return (
            <li key={step}>
              <Link href={`/learn?text=${id}&step=${step}&from=/texts/${id}`} aria-current={now ? "step" : undefined}
                className={`btn w-full justify-start gap-3 px-3 py-2 text-base ${now ? "btn-primary min-h-16 text-lg" : ""}`}>
                <span className={`flex size-10 items-center justify-center rounded-full text-white ${now ? "bg-black/20" : bg} ${!now && !steps[step] ? "opacity-50" : ""}`}><Icon className="size-6" /></span>
                <span className="flex-1 text-start">{t(label)}</span>
                {steps[step] ? (step === "recite" ? <Star className="size-6 fill-current text-recite" aria-label={t("done")} /> : <Check className="size-6 text-accent" strokeWidth={4} aria-label={t("done")} />) : now ? <Play className="size-6 fill-current" /> : <ChevronRight className="size-5 text-muted" />}
              </Link>
            </li>
          );
        })}
      </ol>

      <div className="flex gap-2 rounded-2xl bg-border/50 p-1">
        {views.map((v) => (
          <button key={v.id} onClick={() => { setView(v.id); if (v.id === "cards") setWaiting(false); }} aria-pressed={view === v.id}
            className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-extrabold ${view === v.id ? "bg-surface text-accent shadow-sm" : "text-muted"}`}>
            <v.icon className="size-5" /> {t(v.label)}
            {v.id === "cards" && waiting && <span className="size-2.5 rounded-full bg-build" />}
          </button>
        ))}
      </div>
      {view === "text" && <ReadListen text={text} update={update} patch={patch} />}
      {view === "scene" && <ScenePasses text={text} update={update} />}
      {view === "cards" && <Chunks text={text} />}
      {text.catalog_text_id && <Credits id={text.catalog_text_id} />}

      {open && (
        <Sheet onClose={() => setOpen(null)}>
          {open === "menu" && (
            <div className="grid grid-cols-1 gap-2">
              <button className="btn btn-big justify-start" onClick={() => setOpen("recite")}><Mic className="size-6 text-recite" /> {t("text.reciteAll")}</button>
              {isRecording(text) && <Link href={`/texts/${id}/check`} className="btn btn-big justify-start"><ListChecks className="size-6" /> {t("clip.check")}</Link>}
              {!text.catalog_text_id && <button className="btn btn-big justify-start" onClick={() => setOpen("edit")}><Pencil className="size-6" /> {t("edit")}</button>}
              {!text.catalog_text_id && <Switch on={text.path_position !== null} icon={Route} label={t("path.add")} onChange={setInPath} />}
              <button className="btn btn-big btn-danger justify-start" onClick={remove}><Trash2 className="size-6" /> {t("delete")}</button>
            </div>
          )}
          {open === "edit" && <EditText text={text} onSaved={setText} onClose={() => setOpen(null)} />}
          {open === "recite" && <Recite text={text} update={update} />}
        </Sheet>
      )}
    </div>
  );
}
