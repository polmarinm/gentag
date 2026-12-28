import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sentence, TextWithSentences } from "@/lib/types";

/** What the database has. */
let loaded = { sentences: [] } as unknown as TextWithSentences;
const rpc = vi.fn();
const tts = vi.fn();
vi.mock("@/lib/supabase", () => {
  const done = { data: null, error: null };
  const query: object = new Proxy({}, { get: (_, k) => (k === "then" ? (r: (v: unknown) => void) => r({ data: loaded, error: null }) : () => query) });
  return {
    supabase: { rpc: (...a: unknown[]) => (rpc(...a), Promise.resolve(done)), from: () => query },
    must: (r: { data: unknown }) => r.data,
  };
});
vi.mock("@/lib/sync", () => ({ outbox: () => ({ add: vi.fn() }) }));
vi.mock("@/lib/openrouter", () => ({ onApiKey: () => () => {}, textToSpeech: (...a: unknown[]) => tts(...a) }));
vi.mock("@/lib/media", () => ({ uploadMedia: async () => "path.mp3", removeMedia: vi.fn() }));
const { createText, editLine, editText, voiceSentence, voiceSentences } = await import("@/lib/texts");
const { newSentence } = await import("@/lib/sentences");

const saved = () => rpc.mock.calls.at(-1)![1] as { p_text: { content: string }; p_sentences: Sentence[] };
beforeEach(() => { rpc.mockClear(); tts.mockReset(); });

describe("texts from recordings", () => {
  const lines = [["Hvor skal du hen?", 0, 2], ["Jeg skal hjem. Nu.", 2, 5], ["Farvel!", 5, 6]] as const;
  const sentences = lines.map(([content, start_s, end_s], position) => newSentence("t", { content, paragraph: position }, { position, start_s, end_s, words: [], audio_path: `${position}.mp3`, image_path: `${position}.webp` }));

  it("its lines are kept as they come, each with its place in the recording", async () => {
    await createText({ id: "t", title: "Scene", content: "", source: "video", mediaPath: "v.mp4", lines: sentences }, "da");
    expect(saved().p_sentences.map((s) => [s.content, s.start_s, s.end_s])).toEqual([
      ["Hvor skal du hen?", 0, 2], ["Jeg skal hjem. Nu.", 2, 5], ["Farvel!", 5, 6],
    ]);
  });
  const text = { id: "t", title: "Scene", source_type: "video", sentences } as unknown as TextWithSentences;
  it("correcting a line keeps its moment and its picture, but not its voice", async () => {
    loaded = text;
    await editLine(text, sentences[1].id, " Jeg skal  hjem nu. ", "da");
    expect(saved().p_sentences[1]).toMatchObject({ content: "Jeg skal hjem nu.", start_s: 2, end_s: 5, image_path: "1.webp", audio_path: null, words: null });
    expect(saved().p_sentences[0]).toMatchObject({ content: "Hvor skal du hen?", audio_path: "0.mp3" });
  });
  it("a line with nothing left goes away, but never the last one", async () => {
    loaded = text;
    await editLine(text, sentences[0].id, "", "da");
    expect(saved().p_sentences.map((s) => [s.content, s.position])).toEqual([["Jeg skal hjem. Nu.", 0], ["Farvel!", 1]]);
    loaded = { ...text, sentences: [sentences[0]] };
    await expect(editLine(loaded, sentences[0].id, " ", "da")).rejects.toThrow();
  });
});

it("editing a text needs a title and some content", async () => {
  const text = { id: "t", title: "A", sentences: [newSentence("t", { content: "Hej.", paragraph: 0 })] } as TextWithSentences;
  await expect(editText(text, " ", "Hej.", "da")).rejects.toThrow();
  await expect(editText(text, "A", " \n ", "da")).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
});

describe("voiceSentences", () => {
  let three: Sentence[];
  beforeEach(() => { three = ["Et.", "To.", "Tre."].map((content) => newSentence("t", { content, paragraph: 0 })); });
  const settings = { models: { tts: "m", ttsVoice: "v" } } as Parameters<typeof voiceSentences>[2];

  const clip = { blob: new Blob(), ext: "aac" };

  it("one failure does not stop the others, and is reported", async () => {
    tts.mockResolvedValueOnce(clip).mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(clip);
    const voiced: string[] = [];
    expect((await voiceSentences("u", three, settings, "da", (s) => voiced.push(s.content))).failed).toBe(1);
    expect(voiced).toEqual(["Et.", "Tre."]);
  });
  it("two screens asking for the same one pay for it once, until its voice is deleted", async () => {
    tts.mockResolvedValue(clip);
    const [one] = three;
    await Promise.all([voiceSentence("u", one, settings, "da"), voiceSentence("u", one, settings, "da")]);
    await voiceSentence("u", one, settings, "da");
    expect(tts).toHaveBeenCalledTimes(1);
    loaded = { id: "t", title: "A", source_type: "paste", sentences: [{ ...one, audio_path: "path.mp3" }] } as unknown as TextWithSentences;
    await editLine(loaded, one.id, "Eet.", "da");
    await voiceSentence("u", one, settings, "da");
    expect(tts).toHaveBeenCalledTimes(2);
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
