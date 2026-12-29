import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { TextWithSentences } from "@/lib/types";
import { cleanUp, newLearner, ok, uuid, type Learner } from "./helpers";

/** What the app asks for, asked for real by whoever is `now`. */
let now: Learner;
vi.mock("@/lib/supabase", () => ({
  supabase: { from: (t: string) => now.db.from(t), rpc: (f: string, args?: object) => now.db.rpc(f, args) },
  must: (r: { data: unknown; error: unknown }) => { if (r.error) throw r.error; return r.data; },
}));
vi.mock("@/lib/sync", () => ({ outbox: () => ({ pending: () => [], add: vi.fn() }) }));
vi.mock("@/lib/openrouter", () => ({ onApiKey: () => () => {} }));
vi.mock("@/lib/media", () => ({}));
const { cache } = await import("@/lib/cache");
const { loadPath, ownQuery } = await import("@/lib/path");
const { inLesson, loadText, openLesson, stepsQuery } = await import("@/lib/texts");
beforeEach(() => cache.clear());
afterAll(cleanUp);

const CONTENTS = ["Regeringen forhandler aftalen.", "Jeg er her.", "Krisen forværres.", "Du er her.", "Er du her?", "Ministeren undskylder.", "Her er jeg."];
async function longText(): Promise<string> {
  const id = uuid();
  // Only one has a picture: that must not hide the rest.
  ok(await now.db.rpc("save_text", { p_text: { id, title: "T", content: "x" }, p_sentences: CONTENTS.map((content, i) => ({ id: uuid(), content, ...(i === 2 && { image_path: "p.webp" }) })) }));
  return id;
}

it("a long text shows its lessons in the list, in the path and in the text itself", async () => {
  now = await newLearner("lessons");
  const id = await longText();
  ok(await now.db.from("texts").update({ path_position: 1 }).eq("id", id));
  await openLesson(await loadText(id), 1, "da");
  ok(await now.db.rpc("complete_step", { p_text_id: id, p_step: "listen", p_score: null, p_at: new Date().toISOString(), p_lesson: 1 }));
  const progress = { whole: {}, lessons: [{ n: 1, steps: { listen: true } }, { n: 2, steps: {} }] };
  expect((await ownQuery.queryFn())[0]).toMatchObject({ id, cover: "p.webp", progress });
  expect((await loadPath({ targetCode: "da" } as Parameters<typeof loadPath>[0])).at(-1)).toMatchObject({ id, cover_path: "p.webp", progress });
  expect(await stepsQuery(id).queryFn()).toEqual(progress);
});

it("a lesson is made once, with the easiest, and is the same on every device", async () => {
  now = await newLearner("devices");
  const id = await longText();
  const before = await loadText(id);
  const contents = (t: TextWithSentences) => inLesson(t, 1).map((i) => t.sentences[i].content);
  const first = contents(await openLesson(before, 1, "da"));
  expect(first).toEqual(["Jeg er her.", "Du er her.", "Er du her?", "Her er jeg."]);
  // Another one, that still has the text as it was.
  cache.clear();
  expect(contents(await openLesson(before, 1, "da"))).toEqual(first);
  expect(inLesson(await openLesson(await loadText(id), 2, "da"), 2)).toEqual([0, 2, 5]);
});
