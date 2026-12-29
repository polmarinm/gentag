import { describe, expect, it } from "vitest";
import { piecesOfRow, soundIn, soundsLike } from "../../scripts/catalog/rows.mts";
import { momentOf, nextTake, sentenceSounds, soundsOf, takesOf } from "@/lib/voices";

const two = (name: string) => ({ audio_path: `${name}/1`, audio_path_2: `${name}/2` });

describe("two voices", () => {
  it("offers both, or only the one you chose", () => {
    const paths = (x: Parameters<typeof takesOf>[0], c: Parameters<typeof takesOf>[1]) => takesOf(x, c).map((t) => t.path);
    expect(paths(two("a"), "both")).toEqual(["a/1", "a/2"]);
    expect(paths(two("a"), "second")).toEqual(["a/2"]);
    // With one voice, that is the one you hear whatever you chose.
    expect(paths({ audio_path: "a/1", audio_path_2: null }, "second")).toEqual(["a/1"]);
    expect(paths({ audio_path: null, audio_path_2: null }, "both")).toEqual([]);
  });
  it("each has its own word timings", () => {
    const words = [{ t: "Hej", s: 0, e: 1 }];
    expect(takesOf({ ...two("a"), words, words_2: null }, "both").map((t) => t.words)).toEqual([words, null]);
  });
  it("says it again with the other voice, and slowly with the same one", () => {
    const takes = takesOf(two("b"), "both");
    const [first, again, slowly, more] = [nextTake(takes), nextTake(takes), nextTake(takes, true), nextTake(takes)];
    expect(again).not.toBe(first);
    expect(slowly).toBe(again);
    expect(more).toBe(first);
  });
  it("one thing after another is said by one voice after the other", () => {
    const said = ["c", "d", "e"].map((n) => nextTake(takesOf(two(n), "both"))!.path.slice(-1));
    expect(said[1]).not.toBe(said[0]);
    expect(said[2]).toBe(said[0]);
  });
});

describe("a word of a clip", () => {
  const said = (...all: [string, number, number][]) => all.map(([t, s, e]) => ({ t, s, e }));
  const line = { start_s: 10, end_s: 12, media_path: "u/clip.mp4", words: said(["Han", 10, 10.2], ["er", 10.2, 10.3], ["god", 10.5, 10.8], ["til", 10.8, 11], ["børn.", 11, 11.6]) };
  it("is the moment it was said, whatever the punctuation", () => {
    const { start, end } = momentOf("god til børn", line, "da")!;
    expect([start, end]).toEqual([expect.closeTo(10.45), expect.closeTo(11.72)]);
    expect(momentOf("Han", line, "da")!.start).toBe(10);
  });
  it("is not made up when it isn't there", () => {
    expect(momentOf("god mand", line, "da")).toBeNull();
    expect(momentOf("god", { ...line, words: null }, "da")).toBeNull();
    expect(momentOf("god", { ...line, start_s: null }, "da")).toBeNull();
  });
  it("sounds in a good voice or, failing that, as in the clip, before the one that takes it for English", () => {
    const paths = (audio_path: string | null, from: typeof line | null = line) => soundsOf({ target: "god", audio_path, audio_path_2: null }, from, "da", "both").map((t) => t.path);
    expect(paths("u/audio/1.aac")).toEqual(["u/audio/1.aac"]);
    expect(paths("catalog/da/1.mp3")).toEqual(["catalog/da/1.mp3"]);
    expect(paths("u/audio/1.mp3")).toEqual(["u/clip.mp4"]);
    expect(paths(null)).toEqual(["u/clip.mp4"]);
    expect(paths("u/audio/1.mp3", null)).toEqual(["u/audio/1.mp3"]);
  });
});

it("a whole sentence sounds as in its clip, or else read", () => {
  const read = { ...two("s"), start_s: null, end_s: null };
  expect(sentenceSounds({ ...read, start_s: 2, end_s: 4 }, "clip.mp4", "both")).toEqual([{ path: "clip.mp4", words: null, piece: { start: 2, end: 4 } }]);
  expect(sentenceSounds(read, null, "first").map((t) => t.path)).toEqual(["s/1"]);
});

describe("letters recited in a row", () => {
  it("cuts the row by its silences, without the clicks", () => {
    const [loud, quiet] = [(n: number) => Array(n).fill(0.3), (n: number) => Array(n).fill(0.001)];
    const row = [...quiet(30), ...loud(40), ...quiet(80), ...loud(15), ...quiet(8), ...loud(20), ...quiet(60), ...loud(2), ...quiet(40)];
    // A short pause inside a letter (きっ) doesn't cut it, and a click is not a letter.
    expect(piecesOfRow(row)).toEqual([[24, 83], [144, 206]]);
  });

  it("compares with how it sounds: the kana of a kanji, and Hangul as it is", () => {
    expect(soundIn("ja", "火", "{火|ひ}")).toBe("ひ");
    expect(soundIn("ko", "가", "{가|ga}")).toBe("가");
    expect(soundIn("zh", "三人", "{三|sān}{人|rén}")).toBe("sānrén");
  });

  it("judges by the sound, however it was written", () => {
    for (const [sound, heard, lang] of [["サ", "さあ。", "ja"], ["ひ", "ひっ！", "ja"], ["そ", "そう。", "ja"], ["ん", "うん。", "ja"], ["わ", "は、", "ja"], ["ねこ", "ネコ", "ja"], ["아", "아...", "ko"], ["애", "에", "ko"], ["외", "왜.", "ko"], ["옷", "옫", "ko"], ["안녕하세요", "안녕하세요.", "ko"], ["rì", "Rì.", "zh"], ["huǒshān", "huǒ shān", "zh"]])
      expect(soundsLike(sound, heard, lang), `${sound} ${heard}`).toBe(1);
    for (const [sound, heard, lang] of [["い", "え？", "ja"], ["は", "はい。", "ja"], ["ほ", "はあ。", "ja"], ["あ", "", "ja"], ["어", "오", "ko"], ["차", "자", "ko"], ["가", "까", "ko"], ["shì", "sì", "zh"], ["shān", "sān", "zh"], ["mǎi", "mài", "zh"]])
      expect(soundsLike(sound, heard, lang), `${sound} ${heard}`).toBe(0);
  });
});
