import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/remind/route";
import { deliverable, encrypt, fromB64, newVapidKeys, signature, toB64 } from "@/lib/push";
import { reminder } from "@/lib/reminder";

/** The worked example of RFC 8291, section 5. */
const RFC = {
  message: "When I grow up, I want to be a watermelon",
  own: { publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" },
  to: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

describe("notifications", () => {
  it("are encrypted as in the example of the standard", async () => {
    expect(toB64(await encrypt(RFC.message, RFC.to, RFC.own, fromB64(RFC.salt)))).toBe(RFC.body);
  });

  it("are never encrypted twice the same way", async () => {
    expect(toB64(await encrypt("hej", RFC.to))).not.toBe(toB64(await encrypt("hej", RFC.to)));
  });

  it("carry a signature that can be checked, for that service and for less than a day", async () => {
    const keys = await newVapidKeys();
    const now = Date.UTC(2026, 11, 27);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(await signature("https://web.push.apple.com/abc?x=1", "https://gentag.test", keys, now))!;
    expect(k).toBe(keys.publicKey);
    const [head, body, sign] = jwt.split(".");
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toEqual({ aud: "https://web.push.apple.com", exp: now / 1000 + 12 * 3600, sub: "https://gentag.test" });
    const key = await crypto.subtle.importKey("raw", fromB64(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromB64(sign), new TextEncoder().encode(`${head}.${body}`))).toBe(true);
  });

  it("only go to those who deliver them", () => {
    for (const good of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-db5p.notify.windows.com/w/?token=x"])
      expect(deliverable(good), good).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.com/x", "https://evil.com/fcm.googleapis.com/", "https://push.apple.com.evil/x", "https://fcm.googleapis.com:8443/x", "https://127.0.0.1/x", "nothing"])
      expect(deliverable(bad), bad).toBe(false);
  });

  it("speak the language of the app, and differently to whoever has been away", () => {
    const day = new Date(Date.UTC(2026, 11, 27));
    expect(reminder("es", 1, day).title).not.toBe(reminder("en", 1, day).title);
    expect(reminder("es", 14, day).title).toBe("¿Lo retomamos?");
    expect(new Set([0, 1, 2, 3].map((d) => reminder("en", 1, new Date(day.getTime() + d * 86400_000)).title)).size).toBe(4);
  });
});

describe("the door the database knocks on", () => {
  const ask = (body: unknown, secret = "right") =>
    POST(new Request("https://gentag.test/api/remind", { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify(body) }));
  const device = (path: string) => ({ endpoint: `https://fcm.googleapis.com/${path}`, ...RFC.to, lang: "en", silent: 1 });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const setUp = async () => {
    const keys = await newVapidKeys();
    vi.stubEnv("REMIND_SECRET", "right");
    vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", keys.publicKey);
  };

  it("stays shut without its secret", async () => {
    expect((await ask({ list: [] })).status).toBe(503);
    await setUp();
    expect((await ask({ list: [] }, "wrong")).status).toBe(401);
    expect((await ask({})).status).toBe(400);
  });

  it("sends each one and says which devices are gone", async () => {
    await setUp();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return new Response(null, { status: url.endsWith("old") ? 410 : url.endsWith("bad") ? 500 : 201 });
    });
    const res = await ask({ list: [device("new"), device("old"), device("bad"), { ...device("x"), endpoint: "https://evil.com/x" }] });
    const said = await res.text();
    // send_reminders() looks for this beginning.
    expect(said.startsWith('{"gone":[')).toBe(true);
    expect(JSON.parse(said).sent).toBe(1);
    expect(JSON.parse(said).gone.sort()).toEqual(["https://evil.com/x", "https://fcm.googleapis.com/old"]);
    expect(asked).toHaveLength(3);
  });
});
