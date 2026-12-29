/** Gentag's texts in their order and, after them, what you have brought: and how far you are in each. */
import { cache, keys, recent, stale, withStep } from "./cache";
import { CORE_STEPS } from "./lesson";
import type { Langs } from "./languages";
import { lessonsIn, MOST } from "./split";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { CatalogText, Progress, Steps, TextRow, TextSource, TextStep } from "./types";

export type Stop = Pick<CatalogText, "id" | "title" | "titles" | "level" | "position" | "cover_path" | "emoji"> & {
  /** The path has three parts, in this order. The last is what you brought. */
  part: "basics" | "stories" | "mine";
  /** Your copy, once you have opened it. */
  textId: string | null;
  progress: Progress;
};

/** Stands in for the picture of a text of yours. */
export const FACE: Record<TextSource, string> = { paste: "📄", photo: "📷", video: "🎬", audio: "🎧", writing: "✏️", catalog: "📖" };

/** The first picture there is in a text of yours is its cover. */
export type Covered = { covers: { image_path: string | null }[] };
export const coverOf = (x: Covered) => x.covers[0]?.image_path ?? null;

/** What tells how far you are: the steps done, each with its lesson, and the lesson of each sentence. */
export type Done = { text_steps: { step: TextStep; lesson: number }[]; pieces?: { lesson: number | null }[] };
export const DONE_OF_YOURS = "text_steps(step, lesson), pieces:sentences(lesson)";

const COVERS = { referencedTable: "covers" };
/** Your own texts, with how far you are and their cover. The picture has a name of its own, or asking for one would leave out the other sentences too. */
export const ownTexts = () =>
  supabase.from("texts").select(`id, title, source_type, status, created_at, ${DONE_OF_YOURS}, covers:sentences(image_path)`).neq("source_type", "catalog")
    .not("covers.image_path", "is", null).order("position", COVERS).limit(1, COVERS);

const NOT_BEGUN: Progress = { whole: {}, lessons: [] };

export async function loadPath(langs: Langs): Promise<Stop[]> {
  const [catalog, brought] = await Promise.all([
    supabase
      .from("catalog_texts")
      .select("id, kind, title, titles, level, position, cover_path, emoji, mine:texts(id, text_steps(step, lesson))")
      .eq("language", langs.targetCode)
      .order("position"),
    ownTexts().not("path_position", "is", null).order("created_at"),
  ]);
  const theirs = (must(catalog) as (Omit<Stop, "textId" | "progress" | "part"> & { kind: string; mine: (Done & { id: string })[] })[]).map(({ mine: [mine], kind, ...stop }): Stop => ({
    ...stop,
    part: kind === "story" ? "stories" : "basics",
    textId: mine?.id ?? null,
    progress: mine ? progressOf(mine.id, mine) : NOT_BEGUN,
  }));
  const yours = (must(brought) as (Done & Covered & { id: string; title: string; source_type: TextSource; created_at: string })[]).map((x): Stop => ({
    id: x.id, part: "mine", title: x.title, titles: {}, level: 0, position: placeOfYours(x.created_at), cover_path: coverOf(x), emoji: FACE[x.source_type],
    textId: x.id, progress: progressOf(x.id, x),
  }));
  return [...theirs, ...yours];
}

/** What you bring goes after everything of Gentag's, in the order you brought it: the second it was added is a number no lesson reaches. */
export const placeOfYours = (created: string) => Math.floor(Date.parse(created) / 1000);

/** Whether a text of yours is in the path. Where never changes: at the end. */
export async function putInPath(textId: string, yes = true): Promise<void> {
  must(await supabase.from("texts").update({ path_position: yes ? 1 : null }).eq("id", textId));
  stale(keys.path);
}

/** How far you are in a text, with the steps that are done but haven't reached the server yet. */
export function progressOf(textId: string, { text_steps, pieces = [] }: Done): Progress {
  const stepsOf = (n: number): Steps => Object.fromEntries(text_steps.flatMap((s) => (s.lesson === n ? [[s.step, true]] : [])));
  const given = [...new Set(pieces.flatMap((p) => p.lesson ?? []))].sort((a, b) => a - b);
  const toCome = given.length || pieces.length > MOST ? lessonsIn(pieces.filter((p) => p.lesson === null).length) : 0;
  const last = given.at(-1) ?? 0;
  const saved: Progress = { whole: stepsOf(0), lessons: [...given, ...Array.from({ length: toCome }, (_, i) => last + i + 1)].map((n) => ({ n, steps: stepsOf(n) })) };
  return outbox().pending().reduce((p, o) => (o.type === "step" && o.args.p_text_id === textId ? withStep(p, o.args.p_step as TextStep, (o.args.p_lesson as number | undefined) ?? 0) : p), saved);
}

export const complete = (steps: Steps) => CORE_STEPS.every((s) => steps[s]);
/** What is done of a lesson: also what was done with the text as a whole, which includes it. */
export const stepsIn = ({ whole }: Pick<Progress, "whole">, lesson: { steps: Steps }): Steps => ({ ...whole, ...lesson.steps });
/** A text is finished with its three steps, or with those of all its lessons. */
export const isDone = (p: Progress) => complete(p.whole) || (p.lessons.length > 0 && p.lessons.every((l) => complete(stepsIn(p, l))));

/** One step of a text. `lesson` 0 is the text as a whole; if not, it is the lesson `at` of `of`. */
export type Turn = { step: TextStep; lesson: number; at: number; of: number };
/** The first one missing; null when the text is finished. `within`: the lesson you are in, while there is any of it left. The extra ones are never asked for. */
export function nextTurn(progress: Progress, within = 0): Turn | null {
  if (isDone(progress)) return null;
  const { whole, lessons } = progress;
  const missing = (steps: Steps) => CORE_STEPS.find((s) => !steps[s])!;
  if (!lessons.length) return { step: missing(whole), lesson: 0, at: 0, of: 0 };
  const left = lessons.filter((l) => !complete(stepsIn(progress, l)));
  const lesson = left.find((l) => l.n === within) ?? left[0];
  const { n } = lesson;
  return { step: missing(stepsIn(progress, lesson)), lesson: n, at: lessons.findIndex((l) => l.n === n) + 1, of: lessons.length };
}

/** Where you are: the first text that isn't finished, from where the path goes on (`pathStart`). -1 when there are none left. */
export const currentStop = (stops: Pick<Stop, "position" | "progress">[], pathStart: number): number =>
  stops.findIndex((s) => s.position >= pathStart && !isDone(s.progress));

/** Skipping one: the path goes on from the next. It stays there, for whenever you want it. */
export const afterStop = (stops: Pick<Stop, "position">[], at: number): number => stops[at + 1]?.position ?? stops[at].position + 1;

/**
 * Working on a text that wasn't the next one, the path goes on from it: nobody is sent
 * back to what they have skipped. Null when it stays where it was: going over a finished
 * one is only practice, and something of yours, halfway along the path, is a detour.
 */
export function movedTo(stops: Pick<Stop, "position" | "progress" | "part" | "textId">[], pathStart: number, textId: string): number | null {
  const now = stops[currentStop(stops, pathStart)];
  const to = stops.find((s) => s.textId === textId);
  if (!to || to === now || isDone(to.progress) || (to.part === "mine" && now && now.part !== "mine")) return null;
  return to.position;
}

/** Your copy of the text, made the first time. */
export async function openStop(stop: Pick<Stop, "id" | "textId">, langs: Langs): Promise<string> {
  if (stop.textId) return stop.textId;
  // Got ready while you were looking at the path, or asked for now: only once.
  const textId = await recent({ queryKey: ["copy", stop.id], meta: { passing: true }, queryFn: async () => must(await supabase.rpc("start_catalog_text", { p_catalog_text_id: stop.id, p_base: langs.baseCode })) as string }, Infinity);
  cache.setQueriesData<Stop[]>({ queryKey: keys.path }, (all) => all?.map((s) => (s.id === stop.id ? { ...s, textId } : s)));
  return textId;
}

export const pathQuery = (langs: Langs) => ({ queryKey: [...keys.path, langs.targetCode], queryFn: () => loadPath(langs) });

export type Mine = Pick<TextRow, "id" | "title" | "source_type" | "status"> & { progress: Progress; cover: string | null };
/** What you have brought, the latest first. */
export const ownQuery = {
  queryKey: keys.own,
  queryFn: async (): Promise<Mine[]> => {
    const rows = must(await ownTexts().order("created_at", { ascending: false })) as (Omit<Mine, "progress" | "cover"> & Covered & Done)[];
    return rows.map(({ text_steps, pieces, covers, ...x }) => ({ ...x, cover: coverOf({ covers }), progress: progressOf(x.id, { text_steps, pieces }) }));
  },
};
