import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setGift } from "@/lib/openrouter";
import type { Settings } from "@/lib/settings";
import { record } from "@/lib/voicing";

vi.mock("@/lib/track", () => ({ track: () => {} }));
vi.mock("@/lib/media", () => ({ uploadMedia: async (_u: string, _k: string, blob: Blob) => blob.text() }));
vi.mock("@/lib/speech", () => ({ fromPcm: (x: ArrayBuffer) => x, tidy: (x: unknown) => x, compress: async (x: ArrayBuffer) => ({ blob: new Blob([x]), ext: "m4a" }) }));

const settings = { models: { tts: "google/kore", ttsVoice: "Kore", tts2: "google/puck", ttsVoice2: "Puck" } } as Settings;
const LITTLE = '{"error":{"metadata":{"reason":"weight_exceeds_budget","limit_source":"openrouter_credits"}}}';

/** Only the voices of `fit` are within reach; the others answer with `no`. */
function credit(fit: string[], no = LITTLE) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (_: string, { body }: { body: string }) => {
    const { model } = JSON.parse(body);
    asked.push(model);
    return fit.includes(model) ? new Response(model.padEnd(200), { headers: { "content-type": "audio/pcm" } }) : new Response(no, { status: 402 });
  });
  return asked;
}
const GRANT = "microsoft/mai-voice-2.1-flash";

describe("a voice when there is little credit", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setGift("sk-or-test");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setGift(null);
  });

  it("goes on to the next one that fits", async () => {
    const asked = credit([GRANT]);
    expect((await record("u", "Hej", settings, "da", true)).audio_path.trim()).toBe(GRANT);
    expect(asked).toEqual(["google/kore", "google/puck", GRANT]);
  });

  it("does not ask again, for each sentence, a voice it can't afford", async () => {
    const asked = credit([GRANT]);
    await record("u", "Hej", settings, "da", true);
    await record("u", "Farvel", settings, "da", true);
    expect(asked).toEqual(["google/kore", "google/puck", GRANT, GRANT]);
  });

  it("keeps the usual one when it fits", async () => {
    const asked = credit(["google/kore", "google/puck", GRANT]);
    await record("u", "Hej", settings, "da", true);
    expect(asked).toEqual(["google/kore"]);
  });

  it("does not insist when there is no credit at all", async () => {
    const asked = credit([], "{}");
    await expect(record("u", "Hej", settings, "da", true)).rejects.toThrow(/out of credit/);
    expect(asked).toEqual(["google/kore"]);
  });

  it("says why when nothing fits", async () => {
    credit([]);
    await expect(record("u", "Hej", settings, "sv", true)).rejects.toThrow(/You have credit/);
  });
});
