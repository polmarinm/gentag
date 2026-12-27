import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanUp, newLearner, ok, uuid, visitor, type Learner } from "./helpers";

let ana: Learner;
let bob: Learner;
const spare: string[] = [];
beforeAll(async () => {
  [ana, bob] = [await newLearner("ana"), await newLearner("bob")];
});
afterAll(async () => {
  await cleanUp();
  if (spare.length) await admin.from("invite_codes").delete().in("code", spare);
});

const at = (day: string, time: string) => `${day}T${time}:00Z`;
const device = (l: Learner, path: string = uuid()) => l.db.rpc("save_device", { p_endpoint: `https://fcm.googleapis.com/${path}`, p_p256dh: "k", p_auth: "a" });
const due = async (l: Learner, now: string) => ok(await admin.rpc("take_reminders", { p_now: now })).filter((r: { user_id: string }) => r.user_id === l.id);

describe("invitations", () => {
  it("are only for the owner to make", async () => {
    expect((await ana.db.rpc("create_invite", { p_uses: 1, p_key: null })).error?.message).toBe("NOT_OWNER");
    expect((await visitor().rpc("create_invite", { p_uses: 1, p_key: null })).error).not.toBeNull();
    expect(ok(await ana.db.from("invite_codes").select("*"))).toEqual([]);
  });

  it("nobody can help themselves to someone else's present", async () => {
    const { data } = await ana.db.rpc("gift_key");
    expect(data).toBeNull();
    const mine = ok(await admin.from("profiles").select("invite_code").eq("id", bob.id).single()).invite_code;
    expect(mine).toMatch(/^TEST-/);
    expect((await ana.db.from("profiles").update({ invite_code: mine }).eq("id", ana.id)).error?.message).toContain("cannot be changed");
  });
});

describe("reminders", () => {
  it("only accept real time zones and services that deliver", async () => {
    expect((await ana.db.from("reminders").upsert({ at: "20:00", time_zone: "Mars/Olympus" })).error).not.toBeNull();
    expect((await ana.db.rpc("save_device", { p_endpoint: "https://evil.com/x", p_p256dh: "k", p_auth: "a" })).error).not.toBeNull();
    expect((await visitor().rpc("take_reminders", {})).error).not.toBeNull();
    expect((await ana.db.rpc("take_reminders", {})).error).not.toBeNull();
    expect((await ana.db.rpc("send_reminders", {})).error).not.toBeNull();
  });

  it("arrive once a day, at the hour of whoever asked, and not if they have practised", async () => {
    await admin.from("profiles").update({ created_at: "2030-01-01T00:00:00Z", settings: { uiLanguage: "es" } }).eq("id", ana.id);
    ok(await ana.db.from("reminders").upsert({ at: "20:00", time_zone: "Asia/Tokyo" }).select());
    // Without a device there is nowhere to send it.
    expect(await due(ana, at("2030-01-02", "11:05"))).toEqual([]);
    ok(await device(ana).then((r) => ({ ...r, data: true })));
    expect(await due(ana, at("2030-01-02", "10:55"))).toEqual([]);
    expect(await due(ana, at("2030-01-02", "11:05"))).toEqual([{ user_id: ana.id, lang: "es", silent: 1 }]);
    expect(await due(ana, at("2030-01-02", "11:10"))).toEqual([]);
    // Too late: better tomorrow than in the middle of the night.
    expect(await due(ana, at("2030-01-03", "13:30"))).toEqual([]);
    ok(await ana.db.rpc("record_practice", { p_id: uuid(), p_kind: "listen", p_text_id: null, p_started_at: at("2030-01-04", "01:00"), p_ended_at: at("2030-01-04", "01:05"), p_day: "2030-01-04", p_seconds: 60, p_stats: {} }));
    expect(await due(ana, at("2030-01-04", "11:05"))).toEqual([]);
    expect(await due(ana, at("2030-01-05", "11:05"))).toHaveLength(1);
    // After a week of silence, once a week; after two months, never.
    expect(await due(ana, at("2030-01-14", "11:05"))).toEqual([]);
    expect(await due(ana, at("2030-01-18", "11:05"))).toEqual([{ user_id: ana.id, lang: "es", silent: 14 }]);
    expect(await due(ana, at("2030-03-08", "11:05"))).toEqual([]);
  });

  it("go to whoever is using the device now", async () => {
    const path = uuid();
    ok(await device(ana, path).then((r) => ({ ...r, data: true })));
    ok(await device(bob, path).then((r) => ({ ...r, data: true })));
    const seen = async (l: Learner) => ok(await l.db.from("push_devices").select("endpoint")).some((d) => d.endpoint.endsWith(path));
    expect([await seen(ana), await seen(bob)]).toEqual([false, true]);
  });
});

describe("the analysis", () => {
  it("is not for learners, and leaves out whoever said no", async () => {
    expect((await ana.db.rpc("insights", {})).error).not.toBeNull();
    expect((await visitor().rpc("insights", {})).error).not.toBeNull();
    ok(await bob.db.from("writings").insert({ original: `private-${bob.id}` }).select());
    ok(await ana.db.from("profiles").update({ consent_version: "test", consent_at: new Date().toISOString() }).eq("id", ana.id).select());
    ok(await ana.db.from("writings").insert({ original: `shared-${bob.id}` }).select());
    const said = JSON.stringify(ok(await admin.rpc("insights", { p_days: 1 })));
    expect(said).toContain(`shared-${bob.id}`);
    expect(said).not.toContain(`private-${bob.id}`);
    // Neither who they are nor how to write to them.
    expect(said).not.toContain(ana.id);
    expect(said).not.toContain("@test.local");
  });
});

describe("leaving", () => {
  it("takes everything with it, once the files are gone", async () => {
    const eva = await newLearner("eva");
    ok(await eva.db.from("writings").insert({ original: "bye" }).select());
    const file = `${eva.id}/recitals/x.txt`;
    ok(await eva.db.storage.from("media").upload(file, new Blob(["hej"])));
    expect((await eva.db.rpc("delete_account")).error?.message).toBe("MEDIA_LEFT");
    ok(await eva.db.storage.from("media").remove([file]));
    expect((await eva.db.rpc("delete_account")).error).toBeNull();
    expect(ok(await admin.from("profiles").select("id").eq("id", eva.id))).toEqual([]);
    expect(ok(await admin.from("writings").select("id").eq("user_id", eva.id))).toEqual([]);
    expect((await admin.auth.admin.getUserById(eva.id)).data.user).toBeNull();
    expect((await visitor().rpc("delete_account")).error).not.toBeNull();
  });
});
