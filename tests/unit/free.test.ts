import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { coachTurn, correctWriting, explainWhy, inWords, suggestChunks, translateSegments } from "@/lib/ai";
import { langsOf } from "@/lib/languages";
import { generateImage, keyStatus, setGift, transcribe } from "@/lib/openrouter";
import { resolveSettings } from "@/lib/settings";
import { answer } from "../../scripts/fake-ai.mts";
import { maxOf, openBudget } from "../../scripts/catalog/spend.mts";

vi.mock("@/lib/track", () => ({ track: () => {} }));

describe("the pretend AI answers all that the app asks", () => {
  const langs = langsOf("en", "da");
  beforeAll(() => {
    setGift("sk-or-pretend");
    vi.stubGlobal("fetch", async (url: string, o?: RequestInit) => answer(new URL(url).pathname, o?.body ? JSON.parse(String(o.body)) : {}));
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    setGift(null);
  });

  it("in writing", async () => {
    const lines = ["Hej med dig.", "Jeg har 3 katte."];
    expect(await translateSegments("m", lines, langs)).toHaveLength(2);
    expect(await inWords("m", lines, langs)).toEqual(lines);
    expect((await suggestChunks("m", lines.join(" "), [], langs))[0].target).toBe("Hej");
    expect((await correctWriting("m", lines[0], langs)).corrected).toBe(lines[0]);
    expect(await explainWhy("m", "med dig", null, langs)).toBeTruthy();
    expect((await coachTurn("m", langs, resolveSettings({ settings: null, weekly_goal_minutes: 60 }), { reason: null, weeklyMinutes: 60 }, "", [], "checkin")).proposals).toHaveLength(1);
  });

  it("with sound and pictures", async () => {
    answer("/hear/Jeg%20hedder%20Anna");
    expect((await transcribe("m", new Blob(["x"]), "a.mp3")).text).toBe("Jeg hedder Anna");
    expect((await generateImage("m", "a cactus")).size).toBeGreaterThan(100);
    expect((await answer("/api/v1/audio/speech").arrayBuffer()).byteLength).toBe(48000);
    expect(await keyStatus()).toEqual({ spent: 0, limit: 5 });
  });
});

describe("money", () => {
  const ledger = join(mkdtempSync(join(tmpdir(), "spend-")), "spend.csv");

  it("is not spent unless someone says how much", async () => {
    expect(maxOf(["--again"])).toBeNull();
    expect(maxOf(["--max=0.5"])).toBe(0.5);
    expect(() => maxOf(["--max=lots"])).toThrow(/not an amount/);
    await expect(openBudget("x", null)).rejects.toThrow(/costs money/);
  });

  it("stops at the limit and is written down", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    let spent = 7;
    const budget = await openBudget("voice da", 0.5, async () => ({ spent }), ledger, 0);
    await budget.check();
    spent = 7.4;
    await budget.check();
    spent = 7.6;
    await expect(budget.check()).rejects.toThrow(/Stopped: \$0\.60/);
    await budget.close();
    expect(readFileSync(ledger, "utf8")).toMatch(/,voice da,0\.6000\n$/);
    vi.restoreAllMocks();
  });
});
