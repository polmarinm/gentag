/**
 * What has already been seen, so that nothing is waited for twice.
 *
 * Every screen shows first what is kept here (also on the device, for the next time
 * the app opens) and asks the database behind the scenes. Whatever the learner does
 * is written here at once, and saved afterwards.
 */
import { QueryClient, type FetchQueryOptions, type Query, type QueryKey } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSubscribe, type PersistedClient, type Persister } from "@tanstack/react-query-persist-client";
import { del, get, set } from "idb-keyval";
import type { Item, Progress, Sentence, TextStep, TextWithSentences } from "./types";

const KEEP_MS = 14 * 24 * 3600_000;
/** Going back and forth between two tabs doesn't ask again. */
const FRESH_MS = 5_000;

export const cache = new QueryClient({
  defaultOptions: {
    // Without a connection it fails at once and what there was stays on screen.
    queries: { staleTime: FRESH_MS, gcTime: KEEP_MS, retry: false, networkMode: "always", refetchOnWindowFocus: false },
  },
});

// ───────────── on the device ─────────────

const place = (userId: string) => `gentag.cache.${userId}`;
const WRITE_EVERY_MS = 1000;

function keeper(userId: string): Persister {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: PersistedClient | null = null;
  return {
    persistClient(client) {
      latest = client;
      timer ??= setTimeout(() => {
        timer = null;
        // Nowhere to keep it (a private window): it still works until it is closed.
        if (current?.userId === userId) void set(place(userId), latest).catch(() => {});
      }, WRITE_EVERY_MS);
    },
    restoreClient: () => get<PersistedClient>(place(userId)).catch(() => undefined),
    removeClient: () => del(place(userId)).catch(() => {}),
  };
}

let current: { userId: string; ready: Promise<void>; stop: () => void } | null = null;
/** A phone that doesn't answer about what it keeps must not hold up the app. */
const PATIENCE_MS = 600;

/** Brings back what this learner had seen. Nobody else's is ever mixed in. */
export function openCache(userId: string): Promise<void> {
  if (current?.userId === userId) return current.ready;
  current?.stop();
  cache.clear();
  let stop = () => {};
  const mine = { userId, ready: Promise.resolve(), stop: () => stop() };
  current = mine;
  const options = { queryClient: cache, persister: keeper(userId), maxAge: KEEP_MS, buster: process.env.NEXT_PUBLIC_APP_VERSION ?? "",
    dehydrateOptions: { shouldDehydrateQuery: (q: Query) => q.state.status === "success" && !q.meta?.passing } };
  const restored = persistQueryClientRestore(options).catch(() => {}).then(() => {
    if (current === mine) stop = persistQueryClientSubscribe(options);
  });
  mine.ready = Promise.race([restored, new Promise<void>((r) => setTimeout(r, PATIENCE_MS))]);
  return mine.ready;
}

/** On leaving a shared phone nothing of yours stays on it. */
export async function closeCache() {
  const userId = current?.userId;
  current?.stop();
  current = null;
  cache.clear();
  if (userId) await del(place(userId)).catch(() => {});
}

// ───────────── asking ─────────────

export const keys = {
  path: ["path"] as const,
  own: ["own"] as const,
  queue: ["queue"] as const,
  days: ["days"] as const,
  totals: ["totals"] as const,
  known: ["known"] as const,
  text: (id: string) => ["text", id] as const,
  steps: (id: string) => ["steps", id] as const,
  items: (textId: string) => ["items", textId] as const,
  /** All of them. It starts like those of a text, so that a change in a word reaches both. */
  collection: ["items", "all"] as const,
  item: (id: string) => ["item", id] as const,
};

/** What is kept if it is recent; if not, a new one; and with no connection, whatever there is. */
export async function recent<T>(query: { queryKey: QueryKey; queryFn: () => Promise<T>; meta?: { /** Not worth keeping on the device. */ passing?: boolean } }, maxAge: number): Promise<T> {
  try {
    return await cache.fetchQuery({ ...query, staleTime: maxAge } as FetchQueryOptions<T>);
  } catch (e) {
    const old = cache.getQueryData<T>(query.queryKey);
    if (old === undefined) throw e;
    return old;
  }
}

export const stale = (...which: QueryKey[]) => which.forEach((queryKey) => void cache.invalidateQueries({ queryKey }));

// ───────────── changing it at once ─────────────

/**
 * Shows a change, and then saves it. If it can't be saved, everything goes back to
 * how it was and the error is thrown, for whoever asked to explain it.
 */
export async function optimistic<T>(which: QueryKey[], change: () => void, save: () => Promise<T>): Promise<T> {
  // An answer already on its way would put the old value back.
  await Promise.all(which.map((queryKey) => cache.cancelQueries({ queryKey })));
  const before = which.flatMap((queryKey) => cache.getQueriesData({ queryKey }));
  change();
  try {
    return await save();
  } catch (e) {
    before.forEach(([key, data]) => cache.setQueryData(key, data));
    throw e;
  } finally {
    stale(...which);
  }
}

export const patchText = (id: string, change: (t: TextWithSentences) => TextWithSentences) =>
  cache.setQueryData<TextWithSentences>(keys.text(id), (t) => t && change(t));

/** A voice or a translation that has just arrived shows wherever the sentence is. Written again meanwhile, it is no longer its own. */
export const patchSentence = ({ id, text_id, content }: Pick<Sentence, "id" | "text_id" | "content">, fields: Partial<Sentence>) =>
  patchText(text_id, (t) => ({ ...t, sentences: t.sentences.map((s) => (s.id === id && s.content === content ? { ...s, ...fields } : s)) }));

type AnyStop = { id: string; textId?: string | null; progress: Progress };

/** `lesson` 0 is the text as a whole. */
export const withStep = ({ whole, lessons }: Progress, step: TextStep, lesson: number): Progress =>
  lesson ? { whole, lessons: lessons.map((l) => (l.n === lesson ? { ...l, steps: { ...l.steps, [step]: true } } : l)) } : { whole: { ...whole, [step]: true }, lessons };

/** The step just finished, in the path, in your list and in the text itself. */
export function patchStep(textId: string, step: TextStep, lesson: number) {
  const add = <S extends AnyStop>(all: S[] | undefined) => all?.map((s) => ((s.textId ?? s.id) === textId ? { ...s, progress: withStep(s.progress, step, lesson) } : s));
  cache.setQueriesData<AnyStop[]>({ queryKey: keys.path }, add);
  cache.setQueriesData<AnyStop[]>({ queryKey: keys.own }, add);
  cache.setQueryData<Progress>(keys.steps(textId), (p) => p && withStep(p, step, lesson));
}

export function patchItem(id: string, fields: Partial<Item>) {
  cache.setQueriesData<Item[]>({ queryKey: ["items"] }, (all) => all?.map((i) => (i.id === id ? { ...i, ...fields } : i)));
  cache.setQueryData<Item>(keys.item(id), (i) => i && { ...i, ...fields });
}
