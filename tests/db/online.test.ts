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

describe("the key of the AI", () => {
  const theirs = async (l: Learner) => (await l.db.rpc("my_ai_key")).data;

  it("goes with the account and nobody else can reach it", async () => {
    expect(await theirs(ana)).toBeNull();
    expect((await ana.db.rpc("save_ai_key", { p_key: " sk-or-ana " })).error).toBeNull();
    expect(await theirs(ana)).toBe("sk-or-ana");
    expect(await theirs(bob)).toBeNull();
    expect((await visitor().rpc("my_ai_key")).error).not.toBeNull();
    expect((await visitor().rpc("save_ai_key", { p_key: "sk-x" })).error).not.toBeNull();
    for (const l of [ana, bob]) {
      expect((await l.db.from("ai_keys").select("*")).error).not.toBeNull();
      expect((await l.db.from("ai_keys").insert({ user_id: l.id, secret: uuid() })).error).not.toBeNull();
    }
  });

  it("is replaced and erased for good", async () => {
    await ana.db.rpc("save_ai_key", { p_key: "sk-or-new" });
    expect(await theirs(ana)).toBe("sk-or-new");
    const before = ok(await admin.from("ai_keys").select("secret").eq("user_id", ana.id));
    expect(before).toHaveLength(1);
    await ana.db.rpc("save_ai_key", { p_key: null });
    expect(await theirs(ana)).toBeNull();
    expect(ok(await admin.from("ai_keys").select("secret").eq("user_id", ana.id))).toEqual([]);
  });
});

describe("the weekly goal", () => {
  it("remembers which one there was each day, whatever the app says", async () => {
    const mine = async () => ok(await ana.db.from("profiles").select("weekly_goal_minutes, goal_history").eq("id", ana.id).single());
    expect(await mine()).toEqual({ weekly_goal_minutes: 90, goal_history: {} });
    ok(await ana.db.from("profiles").update({ weekly_goal_minutes: 210, goal_history: { "2020-01-01": 10 } }).eq("id", ana.id).select());
    const { goal_history } = await mine();
    expect(Object.values(goal_history).sort()).toEqual([210, 90]);
    expect(goal_history["0001-01-01"]).toBe(90);
    ok(await ana.db.from("profiles").update({ weekly_goal_minutes: 420 }).eq("id", ana.id).select());
    expect(Object.values((await mine()).goal_history).sort()).toEqual([420, 90]);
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
