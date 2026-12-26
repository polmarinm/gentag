/** Gentag's own texts, in order, and how far you are in each. */
import { CORE_STEPS, STEPS } from "./lesson";
import type { Langs } from "./languages";
import { supabase, must } from "./supabase";
import { outbox } from "./sync";
import type { CatalogText, TextStep } from "./types";

export type Steps = Partial<Record<TextStep, true>>;
export type Stop = Pick<CatalogText, "id" | "title" | "titles" | "level" | "position" | "cover_path" | "emoji"> & {
  /** Your copy, once you have opened it. */
  textId: string | null;
  steps: Steps;
};

export async function loadPath(langs: Langs): Promise<Stop[]> {
  const rows = must(
    await supabase
      .from("catalog_texts")
      .select("id, title, titles, level, position, cover_path, emoji, mine:texts(id, text_steps(step))")
      .eq("language", langs.targetCode)
      .order("position"),
  ) as (Omit<Stop, "textId" | "steps"> & { mine: { id: string; text_steps: { step: TextStep }[] }[] })[];
  return rows.map(({ mine: [mine], ...stop }) => ({
    ...stop,
    textId: mine?.id ?? null,
    steps: mine ? withPending(mine.id, mine.text_steps.map((s) => s.step)) : {},
  }));
}

/** Adds the steps that are done but haven't reached the server yet. */
export function withPending(textId: string, done: TextStep[]): Steps {
  const waiting = outbox().pending().flatMap((o) => (o.type === "step" && o.args.p_text_id === textId ? [o.args.p_step as TextStep] : []));
  return Object.fromEntries([...done, ...waiting].map((s) => [s, true]));
}

export const isDone = (steps: Steps) => CORE_STEPS.every((s) => steps[s]);
/** The first one missing, by heart included; null when all five are done. */
export const nextStep = (steps: Steps): TextStep | null => STEPS.find((s) => !steps[s]) ?? null;

/** Where you are: the first text without its four steps. -1 when there are none left. */
export function currentStop(stops: Pick<Stop, "position" | "steps">[], pathStart: number): number {
  return stops.findIndex((s) => s.position >= pathStart && !isDone(s.steps));
}

/** Your copy of the text, made the first time. */
export async function openStop(stop: Pick<Stop, "id" | "textId">, langs: Langs): Promise<string> {
  return stop.textId ?? must(await supabase.rpc("start_catalog_text", { p_catalog_text_id: stop.id, p_base: langs.baseCode }));
}
