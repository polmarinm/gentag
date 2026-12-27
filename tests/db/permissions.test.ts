import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanUp, newLearner, ok, review, textWithCard, uuid, visitor, type Learner } from "./helpers";

let ana: Learner;
let bob: Learner;
let hers: Awaited<ReturnType<typeof textWithCard>>;
beforeAll(async () => {
  [ana, bob] = [await newLearner("ana"), await newLearner("bob")];
  hers = await textWithCard(ana);
  ok(await ana.db.rpc("record_review", review(hers.card.id, 0)));
  ok(await ana.db.rpc("complete_step", { p_text_id: hers.textId, p_step: "listen", p_score: null, p_at: new Date().toISOString() }));
  ok(await ana.db.from("writings").insert({ original: "secret" }));
});
afterAll(cleanUp);

const PRIVATE = ["profiles", "collections", "texts", "sentences", "items", "cards", "review_logs", "study_sessions",
  "text_steps", "recitations", "writings", "coach_messages", "events", "reminders", "push_devices"];

describe("each learner sees only their own", () => {
  it.each(PRIVATE)("%s", async (table) => {
    const seen = ok(await bob.db.from(table).select("*")) as Record<string, string>[];
    expect(seen.every((r) => (r.user_id ?? r.id) === bob.id)).toBe(true);
    // Not signed in: the door itself is shut.
    expect((await visitor().from(table).select("*")).error?.code).toBe("42501");
  });

  it("cannot answer, undo, edit or overwrite someone else's", async () => {
    expect(ok(await bob.db.rpc("record_review", review(hers.card.id, 1)))).toBe("gone");
    expect(ok(await bob.db.rpc("complete_step", { p_text_id: hers.textId, p_step: "listen", p_score: 1, p_at: new Date().toISOString() }))).toBe("gone");
    const steal = await bob.db.rpc("save_text", {
      p_text: { id: hers.textId, title: "Mine", content: "x" }, p_sentences: [{ id: hers.sentences[0].id, content: "x" }],
    });
    expect(steal.error).not.toBeNull();
    await bob.db.from("texts").update({ title: "Mine" }).eq("id", hers.textId);
    await bob.db.from("texts").delete().eq("id", hers.textId);
    expect(ok(await ana.db.from("texts").select("title").eq("id", hers.textId).single()).title).toBe("Test");
  });

  it("cannot write rows in someone else's name", async () => {
    expect((await bob.db.from("writings").insert({ user_id: ana.id, original: "x" })).error).not.toBeNull();
  });

  it("recordings and photos are private", async () => {
    const path = `${ana.id}/audio/${uuid()}.txt`;
    ok(await ana.db.storage.from("media").upload(path, new Blob(["x"])));
    expect((await bob.db.storage.from("media").download(path)).error).not.toBeNull();
    expect((await bob.db.storage.from("media").createSignedUrl(path, 60)).error).not.toBeNull();
    expect((await bob.db.storage.from("media").upload(`${ana.id}/audio/x.txt`, new Blob(["x"]))).error).not.toBeNull();
    ok(await ana.db.storage.from("media").remove([path]));
  });

  it("visitors cannot call the functions", async () => {
    for (const [fn, args] of [["practice_days", {}], ["learning_stats", { p_tz: "UTC" }], ["next_new_cards", { p_limit: 1 }]] as const)
      expect((await visitor().rpc(fn, args)).error).not.toBeNull();
  });
});

describe("accounts", () => {
  it("nobody makes themselves owner", async () => {
    expect((await bob.db.from("profiles").update({ is_owner: true }).eq("id", bob.id)).error).not.toBeNull();
  });
  it("sign-up needs a valid invite, and each use counts", async () => {
    const attempt = (code?: string) =>
      admin.auth.admin.createUser({ email: `${uuid()}@test.local`, password: uuid(), user_metadata: code ? { invite_code: code } : {} });
    expect((await attempt()).error).not.toBeNull();
    expect((await attempt("NOPE")).error).not.toBeNull();
    const used = ok(await admin.from("invite_codes").select("code, uses_left").like("code", "%-bob"))[0];
    expect(used.uses_left).toBe(0);
    expect((await attempt(used.code)).error).not.toBeNull();
  });
  it("only the owner sees invites", async () => {
    // The very first account is the owner; bob never is.
    expect(ok(await bob.db.from("invite_codes").select("*"))).toEqual([]);
  });
});

describe("usage events", () => {
  const event = () => ({ id: uuid(), at: new Date().toISOString(), name: "test" });
  it("are refused until the learner accepts the notice", async () => {
    expect((await bob.db.from("events").insert(event())).error).not.toBeNull();
    ok(await bob.db.from("profiles").update({ consent_at: new Date().toISOString(), consent_version: "1" }).eq("id", bob.id));
    expect((await bob.db.from("events").insert(event())).error).toBeNull();
  });
  it("cannot be changed afterwards", async () => {
    await bob.db.from("events").update({ name: "other" }).eq("user_id", bob.id);
    await bob.db.from("events").delete().eq("user_id", bob.id);
    expect(ok(await bob.db.from("events").select("name"))).toEqual([{ name: "test" }]);
  });
});

describe("catalog", () => {
  const ids: string[] = [];
  const add = async (published: boolean, language = "da") => {
    const id = uuid();
    ids.push(id);
    ok(await admin.from("catalog_texts").insert({
      id, language, slug: `test-${id}`, kind: "story", level: 1, position: 1, title: "Hej", source: "test", license: "CC BY", published,
    }));
    const [first, second] = [uuid(), uuid()];
    ok(await admin.from("catalog_sentences").insert([
      { id: first, text_id: id, position: 0, content: "Hej Mia.", translations: { es: "Hola, Mia." }, audio_path: "catalog/da/1.mp3" },
      { id: second, text_id: id, position: 1, content: "Farvel.", translations: { es: "Adiós.", en: "Goodbye." }, emoji: "👋" },
    ]));
    ok(await admin.from("catalog_items").insert([
      { text_id: id, sentence_id: first, position: 0, target: "hej", meanings: { es: "hola", en: "hi" } },
      { text_id: id, sentence_id: second, position: 1, target: "farvel", meanings: { es: "adiós" } },
    ]));
    return id;
  };
  afterAll(async () => void (await admin.from("catalog_texts").delete().in("id", ids)));

  it("learners read what is published and cannot write", async () => {
    const [yes, no] = [await add(true), await add(false)];
    expect(ok(await bob.db.from("catalog_texts").select("id").in("id", [yes, no]))).toEqual([{ id: yes }]);
    expect(ok(await bob.db.from("catalog_sentences").select("id").eq("text_id", no))).toEqual([]);
    await bob.db.from("catalog_texts").update({ title: "x" }).eq("id", yes);
    expect(ok(await admin.from("catalog_texts").select("title").eq("id", yes).single()).title).toBe("Hej");
    expect((await bob.db.from("catalog_items").insert({ text_id: yes, position: 9, target: "x" })).error).not.toBeNull();
    expect((await bob.db.storage.from("catalog").upload("x.txt", new Blob(["x"]))).error).not.toBeNull();
    expect((await bob.db.rpc("start_catalog_text", { p_catalog_text_id: no, p_base: "es" })).error).not.toBeNull();
  });

  it("starting one copies it once, with sentences and cards in their language", async () => {
    const id = await add(true);
    const start = () => bob.db.rpc("start_catalog_text", { p_catalog_text_id: id, p_base: "es" }).then(ok);
    const copies = await Promise.all([start(), start(), start()]);
    expect(new Set(copies).size).toBe(1);
    const text = ok(await bob.db.from("texts").select("*, sentences(*), items(*, cards(*))").eq("id", copies[0]).single());
    expect(text.sentences.map((s: { translation: string }) => s.translation).sort()).toEqual(["Adiós.", "Hola, Mia."]);
    expect(text.items).toHaveLength(2);
    const hej = text.items.find((i: { target: string }) => i.target === "hej");
    expect(hej).toMatchObject({ meaning: "hola", context: "Hej Mia." });
    expect(hej.cards).toHaveLength(1);
    expect(text.sentences.find((s: { position: number }) => s.position === 1).emoji).toBe("👋");
    expect(hej.sentence_id).toBe(text.sentences.find((s: { position: number }) => s.position === 0).id);
  });

  it("a new recording reaches those who have already started, except what they recorded themselves", async () => {
    const id = await add(true, "xx");
    const copy = ok(await bob.db.rpc("start_catalog_text", { p_catalog_text_id: id, p_base: "es" }));
    const own = `${bob.id}/audio/mine.mp3`;
    ok(await bob.db.from("items").update({ audio_path: own }).eq("text_id", copy).eq("target", "farvel").select("id"));
    const [one, two] = [{ audio_path: "catalog/xx/1.mp3", audio_path_2: "catalog/xx/2.mp3" }, [{ t: "Hej", s: 0, e: 1 }]];
    ok(await admin.from("catalog_sentences").update({ ...one, words_2: two }).eq("text_id", id).eq("position", 0).select("id"));
    ok(await admin.from("catalog_items").update(one).eq("text_id", id).select("id"));

    expect((await bob.db.rpc("refresh_voices", { p_language: "xx" })).error).not.toBeNull();
    expect(ok(await admin.rpc("refresh_voices", { p_language: "xx" }))).toBe(2);
    expect(await admin.rpc("refresh_voices", { p_language: "xx" }).then((r) => r.data)).toBe(0);
    const text = ok(await bob.db.from("texts").select("sentences(position, audio_path, audio_path_2, words_2), items(target, audio_path)").eq("id", copy).single());
    expect(text.sentences.find((s) => s.position === 0)).toMatchObject({ ...one, words_2: two });
    expect(text.items.map((i) => i.audio_path).sort()).toEqual([own, one.audio_path].sort());
  });

  it("shows English to whoever learns from a language without translations", async () => {
    const copy = ok(await ana.db.rpc("start_catalog_text", { p_catalog_text_id: await add(true), p_base: "ca" }));
    const sentences = ok(await ana.db.from("sentences").select("translation").eq("text_id", copy).order("position"));
    expect(sentences.map((s) => s.translation)).toEqual([null, "Goodbye."]);
    const items = ok(await ana.db.from("items").select("meaning").eq("text_id", copy).order("position"));
    expect(items.map((i) => i.meaning)).toEqual(["hi", ""]);
  });
});

describe("saving texts and chunks", () => {
  it("retrying creates nothing twice, and editing keeps the sentences that stay", async () => {
    const id = uuid();
    const [a, b] = [uuid(), uuid()];
    const save = (sentences: object[], title = "T") => ana.db.rpc("save_text", { p_text: { id, title, content: "x" }, p_sentences: sentences });
    ok(await save([{ id: a, content: "Et." }, { id: b, content: "To." }]));
    ok(await save([{ id: a, content: "Et." }, { id: b, content: "To." }]));
    ok(await save([{ id: b, content: "To!" }]));
    expect(ok(await ana.db.from("sentences").select("id, content, position").eq("text_id", id))).toEqual([{ id: b, content: "To!", position: 0 }]);
    expect((await save([{ id: b, content: "To!" }], "  ")).error?.message).toBe("EMPTY_TITLE");
    expect((await save([])).error?.message).toBe("EMPTY_TEXT");
    const items = [{ id: uuid(), target: "to", meaning: "dos" }];
    ok(await ana.db.rpc("save_items", { p_text_id: id, p_items: items }));
    expect(ok(await ana.db.rpc("save_items", { p_text_id: id, p_items: items }))).toHaveLength(1);
    expect(ok(await ana.db.from("items").select("id, cards(id)").eq("text_id", id))).toHaveLength(1);
  });
});
