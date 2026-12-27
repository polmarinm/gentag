import { describe, expect, it } from "vitest";
import type { Ear } from "@/lib/ai";
import { closestDiff, wordDiff } from "@/lib/diff";
import { asWritten, forgive, judgeSaid, toneOf } from "@/lib/heard";
import { buildStep, judgeWriting, piecesOf, spellIsRight, STEPS } from "@/lib/lesson";
import { asItSounds, blockOf, cutReading, makeReading, romaji, withHelp, type Aid } from "@/lib/reading";
import type { Item } from "@/lib/types";
import { spanOf } from "@/lib/voices";
import { bitsOf, lettersOf, wordsOf } from "@/lib/words";

const JA = "私は学生です。";
const READ = "{私|わたし}は{学生|がくせい}です。";
const over = (content: string, reading: string | null, lang: string, aid: Aid) => withHelp(content, reading, lang, aid).map((b) => b.over);

describe("words", () => {
  it("cuts any language without losing a letter", () => {
    for (const [text, lang, words] of [
      ["Hvor er min kat?", "da", ["Hvor", "er", "min", "kat?"]],
      [JA, "ja", ["私", "は", "学生", "です。"]],
      ["「はい」と言います。", "ja", ["「はい」", "と", "言", "い", "ます。"]],
      ["나는 학생입니다.", "ko", ["나는", "학생입니다."]],
      ["你好，我是学生。", "zh", ["你好，", "我是", "学生。"]],
    ] as [string, string, string[]][]) {
      expect(bitsOf(text, lang).map((b) => b.text).join("")).toBe(text);
      expect(wordsOf(text, lang)).toEqual(words);
    }
  });

  it("knows what a letter is", () => {
    expect(lettersOf("がっこう！")).toEqual(["が", "っ", "こ", "う"]);
    expect(lettersOf("한국 1")).toEqual(["한", "국", "1"]);
  });

  it("finds the word that is sounding, even when it comes twice", () => {
    const words = ["min", "kat,", "min", "kat"].map((t, s) => ({ t, s, e: s }));
    expect(spanOf("min kat, min kat", words, 2)).toEqual({ from: 9, to: 12 });
    expect(spanOf("another text", words, 2)).toBeNull();
  });
});

describe("how it is read", () => {
  it("turns kana into our letters", () => {
    for (const [kana, latin] of Object.entries({
      ねこ: "neko", がっこう: "gakkou", しゃしん: "shashin", ちゃ: "cha", きゃく: "kyaku", じゅう: "juu", まっちゃ: "matcha", コーヒー: "koohii",
      パーティー: "paatii", は: "wa", を: "o", はな: "hana", こんにちは: "konnichiwa", ほん: "hon", つくえ: "tsukue",
    })) expect(romaji(kana), kana).toBe(latin);
  });

  it("puts our letters, kana or nothing over each word", () => {
    expect(over(JA, READ, "ja", "latin")).toEqual(["watashi", "wa", "gakusei", "desu"]);
    expect(over(JA, READ, "ja", "kana")).toEqual(["わたし", null, "がくせい", null]);
    expect(over(JA, READ, "ja", "off")).toEqual([null, null, null, null]);
    // Without knowing how the kanji is read, only the rest.
    expect(over(JA, null, "ja", "latin")).toEqual([null, "wa", null, "desu"]);
    expect(over("你好！", "{你好|nǐ hǎo}！", "zh", "latin")).toEqual(["nǐ hǎo"]);
    expect(over("Hvor er min kat?", null, "da", "latin").every((x) => x === null)).toBe(true);
  });

  it("keeps together what is read together, wherever the phone would cut", () => {
    expect(withHelp("犬と言います。", "{犬|いぬ}と{言い|いい}ます。", "ja", "kana").map((b) => [b.text, b.over, b.from])).toEqual([
      ["犬", "いぬ", 0], ["と", null, 1], ["言い", "いい", 2], ["ます。", null, 4],
    ]);
  });

  it("puts a reading together from what the AI says, and skips what isn't in the text", () => {
    const words = [{ text: "私", reading: "わたし" }, { text: "は", reading: "は" }, { text: "先生", reading: "せんせい" }, { text: "学生", reading: "がくせい" }];
    expect(makeReading(JA, words)).toBe(READ);
    expect(makeReading("猫", [{ text: "犬", reading: "いぬ" }])).toBeNull();
    expect(makeReading("Привет, мир!", [{ text: "Привет", reading: "Privét" }, { text: "мир", reading: "mir" }])).toBe("{Привет|Privét}, {мир|mir}!");
  });

  it("trusts whoever knows where a word ends", () => {
    expect(over("かお", null, "ja", "latin")).not.toEqual(["kao"]);
    expect(makeReading("かおです", [{ text: "かお", reading: "かお" }, { text: "です", reading: "です" }])).toBe("{かお|かお}{です|です}");
    expect(over("かお", "{かお|かお}", "ja", "latin")).toEqual(["kao"]);
    expect(over("かお", "{かお|かお}", "ja", "kana")).toEqual([null]);
    expect(over("は", null, "ja", "latin")).toEqual(["ha"]);
  });

  it("ignores the reading of a text that has changed", () => {
    expect(asItSounds("私は先生です。", READ)).toBe("私は先生です。");
    expect(over("犬です", READ, "ja", "kana")).toEqual([null, null]);
  });

  it("takes a card's reading from its sentence", () => {
    expect(cutReading(JA, READ, "学生です")).toBe("{学生|がくせい}です");
    expect(cutReading(JA, READ, "です")).toBeNull();
    // Half a word has no reading of its own.
    expect(cutReading(JA, READ, "学")).toBeNull();
    expect(cutReading(JA, null, "学生")).toBeNull();
  });

  it("takes Korean blocks apart", () => {
    expect(blockOf("한")).toEqual(["ㅎ", "ㅏ", "ㄴ"]);
    expect(blockOf("가")).toEqual(["ㄱ", "ㅏ"]);
    expect(blockOf("あ")).toEqual([]);
  });
});

describe("writing and saying without spaces", () => {
  it("counts letters, not whole sentences", () => {
    expect(wordDiff(JA, "私は学生です", "ja").accuracy).toBe(1);
    const { accuracy, tokens } = wordDiff(JA, "私は先生です", "ja");
    expect(accuracy).toBeGreaterThan(0.5);
    expect(tokens.filter((t) => t.status === "missing").map((t) => t.word)).toEqual(["学"]);
  });

  it("accepts it as it sounds", () => {
    expect(judgeWriting(JA, "わたしはがくせいです", "ja", READ)).toBe("right");
    expect(judgeWriting(JA, "ワタシはがくせいです", "ja", READ)).toBe("right");
    expect(judgeWriting(JA, "わたしはせんせいです", "ja", READ)).not.toBe("right");
    expect(closestDiff([JA, asItSounds(JA, READ)], "わたしはがくせいです", "ja").accuracy).toBe(1);
  });

  it("writes Chinese like the text does, simplified or traditional", async () => {
    expect(await asWritten("我是學生", "我是学生。", "zh")).toBe("我是学生");
    expect(await asWritten("我是学生", "我是學生。", "yue")).toBe("我是學生");
    expect(await asWritten("Jeg er her", "Jeg er her", "da")).toBe("Jeg er her");
    for (const [said, text] of [["10", "十"], ["12", "十二"], ["3人", "三人"], ["25", "二十五"]]) expect(await asWritten(said, text, "zh")).toBe(text);
    expect(await asWritten("今日は10日", "今日は十日", "ja")).toBe("今日は十日");
    for (const [said, text] of [["10", "10"], ["3", "二"], ["100", "百"]]) expect(await asWritten(said, text, "zh")).toBe(said);
    // In Korean, vowels and final consonants that nobody tells apart, and a lone letter taken for one of ours.
    for (const [said, text] of [["에", "애"], ["왜?", "외"], ["앞", "압"], ["게", "개"], ["옫", "옷"]]) expect(await asWritten(said, text, "ko"), `${said} ${text}`).toBe(text);
    for (const [said, text] of [["자", "차"], ["아", "어"], ["나아", "나비"], ["아이", "아이유"]]) expect(await asWritten(said, text, "ko"), `${said} ${text}`).toBe(said);
    // "I" and "you" sound the same, and each one stays where it was.
    expect(await asWritten("내가 네가", "내가 하고 네가 한다", "ko")).toBe("내가 네가");
  });

  describe("what is said counts by its sound", () => {
    /** Stands for the AI: how each character sounds. */
    const no = async () => {
      throw new Error("not needed");
    };
    const never: Ear = { sounds: no, inWords: no };
    const ear = (sounds: Record<string, string>): Ear => ({
      ...never,
      sounds: async (lines) => lines.map((l) => [...l.replace(/[。\s]/g, "")].map((text) => ({ text, reading: sounds[text] ?? text }))),
    });
    const right = async (said: string, content: string, lang: string, by = never) => (await judgeSaid(said, [{ content }], lang, by)).accuracy === 1;

    it("in Japanese, however it is written down", async () => {
      expect(await right("赤", "あか", "ja", ear({ 赤: "あか" }))).toBe(true);
      expect(await right("秋", "あか", "ja", ear({ 秋: "あき" }))).toBe(false);
      expect(await right("てれび", "テレビ", "ja")).toBe(true);
    });

    it("a lone letter, however it was drawn out or cut short", async () => {
      for (const [said, text] of [["さあ。", "さ"], ["へっ", "へ"], ["ピー", "ピ"], ["B", "び"], ["9", "ク"], ["は、", "わ"], ["うん。", "ん"], ["ザ・ザ・ザ。", "ざ"], ["ず", "づ"], ["10", "じゅ"], ["ぞー", "ぞう"]])
        expect(await right(said, text, "ja"), `${said} ${text}`).toBe(true);
      for (const [said, text] of [["はい", "は"], ["え？", "い"], ["", "あ"], ["いや", "や"], ["すき", "スキー"]]) expect(await right(said, text, "ja"), `${said} ${text}`).toBe(false);
      for (const [said, text] of [["의의.", "의"], ["E", "이"], ["차아~", "차"], ["왜?", "외"], ["4.", "사"]]) expect(await right(said, text, "ko"), `${said} ${text}`).toBe(true);
      // As the lessons have it, with its reading in our letters.
      expect((await judgeSaid("E", [{ content: "이", reading: "{이|i}" }], "ko", never)).accuracy).toBe(1);
      for (const [said, text] of [["자", "차"], ["아이", "아"]]) expect(await right(said, text, "ko"), `${said} ${text}`).toBe(false);
    });

    it("in Chinese, with its tone", async () => {
      const sounds = ear({ 是: "shì", 事: "shì", 四: "sì" });
      expect(await right("是", "事", "zh", sounds)).toBe(true);
      expect(await right("四", "事", "zh", sounds)).toBe(false);
    });

    it("with its numbers in words", async () => {
      const counting: Ear = { ...never, inWords: async (lines) => lines.map((l) => l.replace("3", "tre").replace("4", "fire")) };
      expect(await right("Jeg har 3 katte", "Jeg har tre katte.", "da", counting)).toBe(true);
      expect(await right("Jeg har tre katte", "Jeg har 3 katte.", "da", counting)).toBe(true);
      expect(await right("Jeg har 4 katte", "Jeg har tre katte.", "da", counting)).toBe(false);
    });

    it("whatever spaces it is written with", async () => {
      expect(await right("God dag.", "Goddag!", "da")).toBe(true);
      expect(await right("Hejhej, mor", "Hej hej, mor!", "da")).toBe(true);
      expect(await right("사과 세개 주세요", "사과 세 개 주세요.", "ko")).toBe(true);
      expect(await right("God nat", "Goddag!", "da")).toBe(false);
    });

    it("and says so when it was something else", async () => {
      const tone = async (said: string, content: string) => toneOf(await judgeSaid(said, [{ content }], "da", never));
      expect(await tone("Godmorgen", "Godmorgen!")).toBe("right");
      // What the transcriber wrote for voices that said it perfectly.
      for (const [said, content] of [["Hacker.", "hakker"], ["Osos.", "hos os"], ["Bli ved med at...", "blev ved med at"], ["Godmorn", "Godmorgen!"]]) expect(await tone(said, content)).toBe("right");
      expect(await tone("Godmor", "Godmorgen!")).toBe("close");
      expect(await tone("Godnat", "Godmorgen!")).toBe("wrong");
      expect(await tone("Godnat", "Godaften!")).toBe("wrong");
      expect(await tone("Jeg har en hund", "Jeg har to katte.")).toBe("close");
    });

    it("by heart, forgives how a name is spelt but not a word left out", async () => {
      const recital = async (said: string) => forgive((await judgeSaid(said, [{ content: "Khalai taler med planter." }, { content: "Hun er syv år." }], "da", never)).tokens);
      expect((await recital("Kalai taler med planter. Hun er syv år.")).accuracy).toBe(1);
      const short = await recital("Khalai taler med. Hun er syv år.");
      expect(short.tokens.filter((t) => t.status !== "ok")).toEqual([{ word: "planter.", status: "missing" }]);
    });

    it("asks nobody in the other languages, and does without when nobody answers", async () => {
      expect(await right("Jeg er her", "Jeg er her.", "da")).toBe(true);
      expect(await right("Jeg er der", "Jeg er her.", "da")).toBe(false);
      expect(await right("赤", "あか", "ja")).toBe(false);
    });
  });
});

describe("exercises with other letters", () => {
  const letters = [["あ", "a"], ["い", "i"], ["う", "u"], ["え", "e"], ["お", "o"], ["あお", "blue"], ["いえ", "house"], ["うえ", "up"]]
    .map(([content, translation]) => ({ content, translation, image_path: null, emoji: content.length > 1 ? "🔵" : null }));

  it.each(STEPS)("%s needs no keyboard and can be solved", (step) => {
    for (let n = 0; n < 20; n++)
      for (const e of buildStep(step, letters, "ja")) {
        expect(e.kind).not.toBe("write");
        // Letters among letters and words among words.
        if (e.kind === "choose" && letters[e.s].content.length === 1) expect(e.options.every((i) => letters[i].content.length === 1)).toBe(true);
        if (e.kind === "say") expect(lettersOf(letters[e.s].content).length).toBeGreaterThan(1);
        if (e.kind !== "spell") continue;
        const right = lettersOf(letters[e.s].content);
        expect(right.every((l) => e.tiles.includes(l))).toBe(true);
        expect(e.tiles.length).toBeGreaterThan(right.length);
        expect(spellIsRight(letters[e.s].content, right)).toBe(true);
        expect(spellIsRight(letters[e.s].content, [...right].reverse())).toBe(right.length === 1);
      }
  });

  it("finds cards inside a sentence without spaces", () => {
    const card = { id: "1", target: "学生です" } as Item;
    expect(piecesOf({ content: JA, reading: READ }, [card], "ja").map((p) => p.item?.id ?? null)).toEqual([null, null, "1", "1"]);
  });
});
