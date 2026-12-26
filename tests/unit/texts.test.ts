import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sentence, TextWithSentences } from "@/lib/types";

const rpc = vi.fn();
const tts = vi.fn();
vi.mock("@/lib/supabase", () => {
  const done = { data: null, error: null };
  const query: object = new Proxy({}, { get: (_, k) => (k === "then" ? (r: (v: unknown) => void) => r({ data: { sentences: [] }, error: null }) : () => query) });
  return {
    supabase: { rpc: (...a: unknown[]) => (rpc(...a), Promise.resolve(done)), from: () => query },
    must: (r: { data: unknown }) => r.data,
  };
});
vi.mock("@/lib/sync", () => ({ outbox: () => ({ add: vi.fn() }) }));
vi.mock("@/lib/openrouter", () => ({ textToSpeech: (...a: unknown[]) => tts(...a) }));
vi.mock("@/lib/media", () => ({ uploadMedia: async () => "path.mp3", removeMedia: vi.fn() }));
const { createText, editText, voiceSentences } = await import("@/lib/texts");
const { newSentence } = await import("@/lib/sentences");

const saved = () => rpc.mock.calls.at(-1)![1] as { p_text: { content: string }; p_sentences: Sentence[] };
beforeEach(() => { rpc.mockClear(); tts.mockReset(); });

describe("texts from recordings", () => {
  const segments = [{ start: 0, end: 2, text: " Hvor skal du hen?" }, { start: 2, end: 5, text: " Jeg skal hjem. Nu." }, { start: 5, end: 6, text: " Farvel!" }];
  const scene = { id: "t", title: "Scene", collectionId: "c", source: "video" as const, mediaPath: "v.mp4", segments };

  it("one sentence per subtitle, each with its place in the recording", async () => {
    await createText({ ...scene, content: segments.map((s) => s.text.trim()).join("\n") }, "da");
    expect(saved().p_sentences.map((s) => [s.content, s.start_s, s.end_s])).toEqual([
      ["Hvor skal du hen?", 0, 2], ["Jeg skal hjem. Nu.", 2, 5], ["Farvel!", 5, 6],
    ]);
  });
  it("correcting a line before saving keeps its timing", async () => {
    await createText({ ...scene, content: "Hvor skal du hen?\nJeg skal hjem nu.\nFarvel!" }, "da");
    expect(saved().p_sentences[1]).toMatchObject({ content: "Jeg skal hjem nu.", start_s: 2, end_s: 5 });
  });
});

it("editing a text needs a title and some content", async () => {
  const text = { id: "t", title: "A", sentences: [newSentence("t", { content: "Hej.", paragraph: 0 })] } as TextWithSentences;
  await expect(editText(text, " ", "Hej.", "da")).rejects.toThrow();
  await expect(editText(text, "A", " \n ", "da")).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
});

describe("voiceSentences", () => {
  const three = ["Et.", "To.", "Tre."].map((content) => newSentence("t", { content, paragraph: 0 }));
  const settings = { models: { tts: "m", ttsVoice: "v" } } as Parameters<typeof voiceSentences>[2];

  const clip = { blob: new Blob(), ext: "aac" };

  it("one failure does not stop the others, and is reported", async () => {
    tts.mockResolvedValueOnce(clip).mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(clip);
    const voiced: string[] = [];
    expect((await voiceSentences("u", three, settings, "da", (s) => voiced.push(s.content))).failed).toBe(1);
    expect(voiced).toEqual(["Et.", "Tre."]);
  });
  it("gives up when nothing works, instead of paying for every try", async () => {
    tts.mockRejectedValue(new Error("no key"));
    const many = Array.from({ length: 20 }, (_, i) => newSentence("t", { content: `Nr. ${i}`, paragraph: 0 }));
    expect((await voiceSentences("u", many, settings, "da")).failed).toBe(20);
    expect(tts.mock.calls.length).toBeLessThan(10);
  });
  it("only asks for what is missing", async () => {
    tts.mockResolvedValue(clip);
    await voiceSentences("u", [{ ...three[0], audio_path: "a" }, { ...three[1], start_s: 3 }, three[2]], settings, "da");
    expect(tts).toHaveBeenCalledTimes(1);
  });
  it("both voices read it, and one is enough if the other fails", async () => {
    const two = { models: { ...settings.models, tts2: "n", ttsVoice2: "w" } } as typeof settings;
    tts.mockResolvedValueOnce(clip).mockResolvedValueOnce(clip);
    const voiced: Sentence[] = [];
    await voiceSentences("u", [three[0]], two, "da", (s) => voiced.push(s));
    expect(tts.mock.calls.map(([speaker]) => speaker)).toEqual([{ model: "m", voice: "v" }, { model: "n", voice: "w" }]);
    tts.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(clip);
    expect((await voiceSentences("u", [three[1]], two, "da", (s) => voiced.push(s))).failed).toBe(0);
    expect(voiced.map((s) => [!!s.audio_path, !!s.audio_path_2])).toEqual([[true, true], [true, false]]);
  });
});
