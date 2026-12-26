import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanUp, newLearner, ok, review, textWithCard, uuid, type Learner } from "./helpers";

let ana: Learner;
beforeAll(async () => { ana = await newLearner("ana-practice"); });
afterAll(cleanUp);

const practice = (over: Record<string, unknown> = {}) => ({
  p_id: uuid(), p_kind: "listen", p_text_id: null, p_started_at: "2026-12-26T10:00:00Z", p_ended_at: "2026-12-26T10:05:00Z",
  p_day: "2026-12-26", p_seconds: 240, ...over,
});

describe("record_practice", () => {
  it("grows, and an old repeat never shrinks it", async () => {
    const bea = await newLearner("bea");
    const p = practice();
    ok(await bea.db.rpc("record_practice", { ...p, p_seconds: 60 }));
    ok(await bea.db.rpc("record_practice", p));
    ok(await bea.db.rpc("record_practice", { ...p, p_seconds: 60 }));
    expect(ok(await bea.db.rpc("practice_days"))).toEqual([{ day: "2026-12-26", seconds: 240, points: 0 }]);
  });
  it("adds up by day", async () => {
    const leo = await newLearner("leo");
    ok(await leo.db.rpc("record_practice", practice({ p_seconds: 100 })));
    ok(await leo.db.rpc("record_practice", practice({ p_seconds: 50 })));
    ok(await leo.db.rpc("record_practice", practice({ p_day: "2026-12-25" })));
    expect(ok(await leo.db.rpc("practice_days"))).toEqual([
      { day: "2026-12-25", seconds: 240, points: 0 }, { day: "2026-12-26", seconds: 150, points: 0 },
    ]);
    expect(ok(await leo.db.rpc("practice_days", { p_from: "2026-12-26" }))).toHaveLength(1);
  });
  it("refuses impossible times", async () => {
    expect((await ana.db.rpc("record_practice", practice({ p_seconds: 3000 }))).error).not.toBeNull();
    expect((await ana.db.rpc("record_practice", practice({ p_day: "2026-12-20" }))).error).not.toBeNull();
    expect((await ana.db.rpc("record_practice", practice({ p_seconds: -5 }))).error).not.toBeNull();
  });
  it("still counts if the text was deleted meanwhile", async () => {
    expect(ok(await ana.db.rpc("record_practice", practice({ p_text_id: uuid() })))).toBe("ok");
  });
});

describe("learning_stats", () => {
  it("counts beyond the 1000 rows the API returns at most", async () => {
    const max = await newLearner("max");
    const { card } = await textWithCard(max);
    const rows = Array.from({ length: 2500 }, (_, i) => ({
      user_id: max.id, card_id: card.id, rating: i % 10 === 0 ? 1 : 3, state: 2, duration_ms: 1000,
      reviewed_at: new Date(Date.now() - (i % 20) * 86400_000).toISOString(),
    }));
    ok(await admin.from("review_logs").insert(rows));
    const s = ok(await max.db.rpc("learning_stats", { p_tz: "Europe/Copenhagen", p_days: 30 }));
    expect(s.reviews).toMatchObject({ total: 2500, graded: 2500, recalled: 2250, ms: 2_500_000 });
    expect(s.per_day).toHaveLength(30);
    expect(s.per_day.reduce((n: number, d: { count: number }) => n + d.count, 0)).toBe(2500);
  });

  it("uses the learner's own day", async () => {
    const kim = await newLearner("kim");
    const { card } = await textWithCard(kim);
    const r = review(card.id, 0);
    ok(await kim.db.rpc("record_review", r));
    const at = new Date(Date.now() - 36 * 3600_000);
    at.setUTCHours(23, 30, 0, 0); // already the next day in Copenhagen, still the same in New York
    ok(await admin.from("review_logs").update({ reviewed_at: at.toISOString() }).eq("id", r.p_id));
    const dayIn = async (tz: string) =>
      ok(await kim.db.rpc("learning_stats", { p_tz: tz, p_days: 30 })).per_day.find((d: { count: number }) => d.count).day;
    const local = (tz: string) => at.toLocaleDateString("en-CA", { timeZone: tz });
    expect(await dayIn("Europe/Copenhagen")).toBe(local("Europe/Copenhagen"));
    expect(await dayIn("America/New_York")).toBe(local("America/New_York"));
    expect(local("Europe/Copenhagen")).not.toBe(local("America/New_York"));
  });

  it("is empty but valid for a new learner", async () => {
    const zoe = await newLearner("zoe");
    const s = ok(await zoe.db.rpc("learning_stats", { p_tz: "UTC", p_days: 30 }));
    expect(s.cards.total).toBe(0);
    expect(s.leeches).toEqual([]);
  });
});

describe("complete_step", () => {
  it("unlocks the text, counts repeats once each, and keeps the best score", async () => {
    const textId = uuid();
    ok(await ana.db.rpc("save_text", { p_text: { id: textId, title: "T", content: "x" }, p_sentences: [{ id: uuid(), content: "x" }] }));
    const step = { p_text_id: textId, p_step: "recite", p_score: 0.9, p_at: "2026-12-26T10:00:00Z" };
    ok(await ana.db.rpc("complete_step", step));
    ok(await ana.db.rpc("complete_step", step));
    ok(await ana.db.rpc("complete_step", { ...step, p_score: 0.5, p_at: "2026-12-26T11:00:00Z" }));
    expect(ok(await ana.db.from("text_steps").select("*").eq("text_id", textId).single())).toMatchObject({ times: 2, best_score: 0.9 });
    expect(ok(await ana.db.from("texts").select("*").eq("id", textId).single())).toMatchObject({
      status: "memorized", first_studied_at: "2026-12-26T10:00:00+00:00",
    });
    expect(ok(await ana.db.rpc("complete_step", { ...step, p_text_id: uuid() }))).toBe("gone");
  });
});
