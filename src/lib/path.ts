/** Gentag's texts in their order and, after them, what you have brought: and how far you are in each. */
import { cache, keys, recent, stale } from "./cache";
import { CORE_STEPS } from "./lesson";
import type { Langs } from "./languages";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { CatalogText, TextRow, TextSource, TextStep } from "./types";

export type Steps = Partial<Record<TextStep, true>>;
export type Stop = Pick<CatalogText, "id" | "title" | "titles" | "level" | "position" | "cover_path" | "emoji"> & {
  /** The path has three parts, in this order. The last is what you brought. */
  part: "basics" | "stories" | "mine";
  /** Your copy, once you have opened it. */
  textId: string | null;
  steps: Steps;
};

/** Stands in for the picture of a text of yours. */
export const FACE: Record<TextSource, string> = { paste: "📄", photo: "📷", video: "🎬", audio: "🎧", writing: "✏️", catalog: "📖" };

/** The first picture there is in a text of yours is its cover. */
export type Covered = { sentences: { image_path: string | null }[] };
export const coverOf = (x: Covered) => x.sentences[0]?.image_path ?? null;
const OF_SENTENCES = { referencedTable: "sentences" };

/** Your own texts, with their steps and their cover. */
export const ownTexts = () =>
  supabase.from("texts").select("id, title, source_type, status, created_at, text_steps(step), sentences(image_path)").neq("source_type", "catalog")
    .not("sentences.image_path", "is", null).order("position", OF_SENTENCES).limit(1, OF_SENTENCES);

type Done = { id: string; text_steps: { step: TextStep }[] };

export async function loadPath(langs: Langs): Promise<Stop[]> {
  const [catalog, brought] = await Promise.all([
    supabase
      .from("catalog_texts")
      .select("id, kind, title, titles, level, position, cover_path, emoji, mine:texts(id, text_steps(step))")
      .eq("language", langs.targetCode)
      .order("position"),
    ownTexts().not("path_position", "is", null).order("created_at"),
  ]);
  const theirs = (must(catalog) as (Omit<Stop, "textId" | "steps" | "part"> & { kind: string; mine: Done[] })[]).map(({ mine: [mine], kind, ...stop }): Stop => ({
    ...stop,
    part: kind === "story" ? "stories" : "basics",
    textId: mine?.id ?? null,
    steps: mine ? withPending(mine.id, mine.text_steps.map((s) => s.step)) : {},
  }));
  const yours = (must(brought) as (Done & Covered & { title: string; source_type: TextSource; created_at: string })[]).map((x): Stop => ({
    id: x.id, part: "mine", title: x.title, titles: {}, level: 0, position: placeOfYours(x.created_at), cover_path: coverOf(x), emoji: FACE[x.source_type],
    textId: x.id, steps: withPending(x.id, x.text_steps.map((s) => s.step)),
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

/** Adds the steps that are done but haven't reached the server yet. */
export function withPending(textId: string, done: TextStep[]): Steps {
  const waiting = outbox().pending().flatMap((o) => (o.type === "step" && o.args.p_text_id === textId ? [o.args.p_step as TextStep] : []));
  return Object.fromEntries([...done, ...waiting].map((s) => [s, true]));
}

export const isDone = (steps: Steps) => CORE_STEPS.every((s) => steps[s]);
/** The first one missing; null when the text is finished. The extra ones are never asked for. */
export const nextStep = (steps: Steps): TextStep | null => CORE_STEPS.find((s) => !steps[s]) ?? null;

/** Where you are: the first text that isn't finished, from where the path goes on (`pathStart`). -1 when there are none left. */
export const currentStop = (stops: Pick<Stop, "position" | "steps">[], pathStart: number): number =>
  stops.findIndex((s) => s.position >= pathStart && !isDone(s.steps));

/** Skipping one: the path goes on from the next. It stays there, for whenever you want it. */
export const afterStop = (stops: Pick<Stop, "position">[], at: number): number => stops[at + 1]?.position ?? stops[at].position + 1;

/**
 * Working on a text that wasn't the next one, the path goes on from it: nobody is sent
 * back to what they have skipped. Null when it stays where it was: going over a finished
 * one is only practice, and something of yours, halfway along the path, is a detour.
 */
export function movedTo(stops: Pick<Stop, "position" | "steps" | "part" | "textId">[], pathStart: number, textId: string): number | null {
  const now = stops[currentStop(stops, pathStart)];
  const to = stops.find((s) => s.textId === textId);
  if (!to || to === now || isDone(to.steps) || (to.part === "mine" && now && now.part !== "mine")) return null;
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

export type Mine = Pick<TextRow, "id" | "title" | "source_type" | "status"> & { steps: Steps; cover: string | null };
/** What you have brought, the latest first. */
export const ownQuery = {
  queryKey: keys.own,
  queryFn: async (): Promise<Mine[]> => {
    const rows = must(await ownTexts().order("created_at", { ascending: false })) as (Omit<Mine, "steps" | "cover"> & Covered & { text_steps: { step: TextStep }[] })[];
    return rows.map(({ text_steps, sentences, ...x }) => ({ ...x, cover: coverOf({ sentences }), steps: withPending(x.id, text_steps.map((s) => s.step)) }));
  },
};
