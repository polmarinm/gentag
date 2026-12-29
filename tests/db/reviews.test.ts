import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanUp, newLearner, ok, review, textWithCard, uuid, type Learner } from "./helpers";

let ana: Learner;
beforeAll(async () => { ana = await newLearner("ana-reviews"); });
afterAll(cleanUp);

const cardOf = async (id: string) => ok(await ana.db.from("cards").select("*").eq("id", id).single());
const logsOf = async (id: string) => ok(await ana.db.from("review_logs").select("*").eq("card_id", id));

describe("record_review", () => {
  it("saves the card and its log together", async () => {
    const { card } = await textWithCard(ana);
    expect(ok(await ana.db.rpc("record_review", review(card.id, 0)))).toBe("ok");
    expect(await cardOf(card.id)).toMatchObject({ reps: 1, state: 2, stability: 3 });
    expect(await logsOf(card.id)).toHaveLength(1);
  });

  it("sending the same answer twice counts once", async () => {
    const { card } = await textWithCard(ana);
    const r = review(card.id, 0);
    expect(ok(await ana.db.rpc("record_review", r))).toBe("ok");
    expect(ok(await ana.db.rpc("record_review", r))).toBe("duplicate");
    expect((await cardOf(card.id)).reps).toBe(1);
    expect(await logsOf(card.id)).toHaveLength(1);
  });

  it("two different answers to the same showing count once, even at the same time", async () => {
    const { card } = await textWithCard(ana);
    const results = await Promise.all([1, 2, 3, 4].map(() => ana.db.rpc("record_review", review(card.id, 0)).then(ok)));
    expect(results.sort()).toEqual(["ok", "stale", "stale", "stale"]);
    expect(await logsOf(card.id)).toHaveLength(1);
  });

  it("answering a deleted card does no harm", async () => {
    expect(ok(await ana.db.rpc("record_review", review(uuid(), 0)))).toBe("gone");
  });

  it("a device clock in the future does not write future reviews", async () => {
    const { card } = await textWithCard(ana);
    ok(await ana.db.rpc("record_review", review(card.id, 0, { p_reviewed_at: "2099-01-01T00:00:00Z" })));
    expect(new Date((await logsOf(card.id))[0].reviewed_at).getTime()).toBeLessThan(Date.now() + 60_000);
  });
});

describe("undo_review", () => {
  it("puts everything back, including the “say it” card it unlocked", async () => {
    const { card, itemId } = await textWithCard(ana);
    const r = review(card.id, 0, { p_unlock_production: true });
    ok(await ana.db.rpc("record_review", r));
    expect(ok(await ana.db.from("cards").select("id").eq("item_id", itemId))).toHaveLength(2);
    expect(ok(await ana.db.rpc("undo_review", { p_id: r.p_id }))).toBe("ok");
    expect(await cardOf(card.id)).toEqual(card);
    expect(ok(await ana.db.from("cards").select("id").eq("item_id", itemId))).toHaveLength(1);
    expect(await logsOf(card.id)).toHaveLength(0);
    expect(ok(await ana.db.rpc("undo_review", { p_id: r.p_id }))).toBe("gone");
  });

  it("only takes back the latest answer", async () => {
    const { card } = await textWithCard(ana);
    const first = review(card.id, 0);
    ok(await ana.db.rpc("record_review", first));
    ok(await ana.db.rpc("record_review", review(card.id, 1)));
    expect(ok(await ana.db.rpc("undo_review", { p_id: first.p_id }))).toBe("stale");
    expect((await cardOf(card.id)).reps).toBe(2);
  });
});

describe("next_new_cards", () => {
  it("follows the order the texts were studied, then the order of the text", async () => {
    const eva = await newLearner("eva");
    const make = async (title: string, studied: string | null, targets: string[]) => {
      const id = uuid();
      ok(await eva.db.rpc("save_text", { p_text: { id, title, content: "x", first_studied_at: studied }, p_sentences: [{ id: uuid(), content: "x" }] }));
      ok(await eva.db.rpc("save_items", { p_text_id: id, p_items: targets.map((target) => ({ id: uuid(), target, meaning: "m" })) }));
    };
    await make("second", "2026-12-20T10:00:00Z", ["c", "d"]);
    await make("first", "2026-12-10T10:00:00Z", ["a", "b"]);
    await make("not studied", null, ["z"]);
    const cards = ok(await eva.db.rpc("next_new_cards", { p_limit: 3 }).select("*, item:items(target)")) as unknown as { item: { target: string } }[];
    expect(cards.map((c) => c.item.target)).toEqual(["a", "b", "c"]);
    expect(ok(await eva.db.rpc("next_new_cards", { p_limit: 99 }))).toHaveLength(4);
  });
  it("a loose card waits for no text and goes first", async () => {
    const iben = await newLearner("iben");
    await textWithCard(iben, "fra en tekst");
    const [loose] = ok(await iben.db.rpc("save_items", { p_text_id: null, p_items: [{ id: uuid(), target: "på gaden", meaning: "en la calle" }] })) as { text_id: string | null }[];
    expect(loose.text_id).toBeNull();
    const cards = ok(await iben.db.rpc("next_new_cards", { p_limit: 9 }).select("*, item:items(target)")) as unknown as { item: { target: string } }[];
    expect(cards.map((c) => c.item.target)).toEqual(["på gaden", "fra en tekst"]);
  });
});
