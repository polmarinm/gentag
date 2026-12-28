/** Gentag's texts and those of yours you want in between, in order, and how far you are in each. */
import { CORE_STEPS } from "./lesson";
import type { Langs } from "./languages";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { CatalogText, TextSource, TextStep } from "./types";

export type Steps = Partial<Record<TextStep, true>>;
export type Stop = Pick<CatalogText, "id" | "title" | "titles" | "level" | "position" | "cover_path" | "emoji"> & {
  /** Your copy, once you have opened it. */
  textId: string | null;
  steps: Steps;
  /** One you brought. */
  own?: true;
};

/** Stands in for the picture of a text of yours. */
export const FACE: Record<TextSource, string> = { paste: "📄", photo: "📷", video: "🎬", audio: "🎧", writing: "✏️", catalog: "📖" };

/** The first picture there is in a text of yours is its cover. */
export type Covered = { sentences: { image_path: string | null }[] };
export const coverOf = (x: Covered) => x.sentences[0]?.image_path ?? null;
const OF_SENTENCES = { referencedTable: "sentences" };

/** Your own texts, with their steps and their cover. */
export const ownTexts = () =>
  supabase.from("texts").select("id, title, source_type, status, path_position, text_steps(step), sentences(image_path)").neq("source_type", "catalog")
    .not("sentences.image_path", "is", null).order("position", OF_SENTENCES).limit(1, OF_SENTENCES);

type Done = { id: string; text_steps: { step: TextStep }[] };

export async function loadPath(langs: Langs): Promise<Stop[]> {
  const [catalog, brought] = await Promise.all([
    supabase
      .from("catalog_texts")
      .select("id, title, titles, level, position, cover_path, emoji, mine:texts(id, text_steps(step))")
      .eq("language", langs.targetCode)
      .order("position"),
    ownTexts().not("path_position", "is", null),
  ]);
  const theirs = (must(catalog) as (Omit<Stop, "textId" | "steps" | "own"> & { mine: Done[] })[]).map(({ mine: [mine], ...stop }): Stop => ({
    ...stop,
    textId: mine?.id ?? null,
    steps: mine ? withPending(mine.id, mine.text_steps.map((s) => s.step)) : {},
  }));
  const yours = (must(brought) as (Done & Covered & { title: string; source_type: TextSource; path_position: number })[]).map((x): Stop => ({
    id: x.id, title: x.title, titles: {}, level: 0, position: x.path_position, cover_path: coverOf(x), emoji: FACE[x.source_type],
    textId: x.id, steps: withPending(x.id, x.text_steps.map((s) => s.step)), own: true,
  }));
  return inOrder([...theirs, ...yours]);
}

/** Yours count as the level they are in the middle of. */
export function inOrder(stops: Stop[]): Stop[] {
  let level = 0;
  return stops.toSorted((a, b) => a.position - b.position).map((s) => ({ ...s, level: (level = s.own ? level : s.level) }));
}

/** Where a text of yours goes: right after the one you are on, and after those you had already put there. */
export function nextPlace(stops: Pick<Stop, "position" | "own">[], at: number): number {
  if (at < 0) return (stops.at(-1)?.position ?? 0) + 1;
  let last = at;
  while (stops[last + 1]?.own) last++;
  const after = stops[last + 1]?.position ?? stops[last].position + 2;
  return (stops[last].position + after) / 2;
}

export async function joinPath(textId: string, langs: Langs, pathStart: number): Promise<number> {
  const stops = await loadPath(langs);
  const path_position = nextPlace(stops, currentStop(stops, pathStart));
  must(await supabase.from("texts").update({ path_position }).eq("id", textId));
  return path_position;
}

/** Adds the steps that are done but haven't reached the server yet. */
export function withPending(textId: string, done: TextStep[]): Steps {
  const waiting = outbox().pending().flatMap((o) => (o.type === "step" && o.args.p_text_id === textId ? [o.args.p_step as TextStep] : []));
  return Object.fromEntries([...done, ...waiting].map((s) => [s, true]));
}

export const isDone = (steps: Steps) => CORE_STEPS.every((s) => steps[s]);
/** The first one missing; null when the text is finished. By heart is never asked for. */
export const nextStep = (steps: Steps): TextStep | null => CORE_STEPS.find((s) => !steps[s]) ?? null;

/** Where you are: the first text without its four steps. -1 when there are none left. */
export function currentStop(stops: Pick<Stop, "position" | "steps">[], pathStart: number): number {
  return stops.findIndex((s) => s.position >= pathStart && !isDone(s.steps));
}

/** Your copy of the text, made the first time. */
export async function openStop(stop: Pick<Stop, "id" | "textId">, langs: Langs): Promise<string> {
  return stop.textId ?? must(await supabase.rpc("start_catalog_text", { p_catalog_text_id: stop.id, p_base: langs.baseCode }));
}
