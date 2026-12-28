import { describe, expect, it } from "vitest";
import { joinSentences, linesOf, newSentence, reconcileSentences, splitSentences, splitSegments, titleOf, type Heard } from "@/lib/sentences";

const contents = (text: string, lang: string) => splitSentences(text, lang).map((s) => s.content);

describe("splitSentences", () => {
  it("splits and keeps paragraphs", () => {
    expect(splitSentences("Jeg hedder Mia. Jeg bor i Aarhus.\n\nHvad hedder du?", "da")).toEqual([
      { content: "Jeg hedder Mia.", paragraph: 0 },
      { content: "Jeg bor i Aarhus.", paragraph: 0 },
      { content: "Hvad hedder du?", paragraph: 1 },
    ]);
  });
  it("does not split at abbreviations", () => {
    expect(contents("Toget går kl. 8 i morgen. Vi ses.", "da")).toEqual(["Toget går kl. 8 i morgen.", "Vi ses."]);
    expect(contents("Hr. Jensen køber f.eks. Mælk og brød.", "da")).toHaveLength(1);
  });
  it("an abbreviation in one language is a word in another", () => {
    expect(contents("Han skammede sig. Så gik han ud. Det regnede.", "da")).toEqual(["Han skammede sig.", "Så gik han ud.", "Det regnede."]);
    expect(contents("Il sig. Rossi arriva domani.", "it")).toHaveLength(1);
  });
  it("keeps a quote with who said it", () => {
    expect(contents("”Kom nu!” sagde hun. Han løb.", "da")).toEqual(["”Kom nu!” sagde hun.", "Han løb."]);
  });
  it("splits languages without spaces", () => {
    expect(contents("私は学生です。東京に住んでいます。", "ja")).toEqual(["私は学生です。", "東京に住んでいます。"]);
    expect(joinSentences(splitSentences("你好。我叫小明。", "zh"), "zh")).toBe("你好。我叫小明。");
  });
  it("ignores lines without words", () => {
    expect(contents("***\n\nHej.\n - \n", "da")).toEqual(["Hej."]);
  });
  it("joining and splitting gives the same text back", () => {
    const text = "Et hus. En have.\nEn hund!";
    expect(joinSentences(splitSentences(text, "da"), "da")).toBe(text);
  });
});

describe("reconcileSentences", () => {
  const old = ["Et.", "To.", "Tre."].map((content, i) =>
    newSentence("t", { content, paragraph: 0 }, { position: i, audio_path: `a${i}`, translation: `t${i}`, start_s: i, end_s: i + 1 }),
  );
  const next = (...c: string[]) => c.map((content) => ({ content, paragraph: 0 }));

  it("keeps untouched sentences whole", () => {
    expect(reconcileSentences("t", old, next("Et.", "To.", "Tre."))).toEqual(old);
  });
  it("a reworded sentence keeps its id and timing but not its voice", () => {
    const out = reconcileSentences("t", old, next("Et.", "To to.", "Tre."));
    expect(out[1]).toMatchObject({ id: old[1].id, content: "To to.", audio_path: null, translation: null, start_s: 1, end_s: 2 });
    expect([out[0], out[2]]).toEqual([old[0], old[2]]);
  });
  it("inserting and deleting leaves the others alone and renumbers", () => {
    const inserted = reconcileSentences("t", old, next("Et.", "Ny.", "To.", "Tre."));
    expect(inserted.map((s) => s.audio_path)).toEqual(["a0", null, "a1", "a2"]);
    expect(inserted.map((s) => s.position)).toEqual([0, 1, 2, 3]);
    expect(new Set(inserted.map((s) => s.id)).size).toBe(4);
    expect(reconcileSentences("t", old, next("Et.", "Tre.")).map((s) => s.id)).toEqual([old[0].id, old[2].id]);
  });
  it("splitting one line in two does not invent timings", () => {
    const out = reconcileSentences("t", old, next("Et.", "To", "to.", "Tre."));
    expect(out[1].start_s).toBeNull();
    expect(out[2].start_s).toBeNull();
    expect(out[3].start_s).toBe(2);
  });
});

describe("a text without a title", () => {
  it("is called by how it begins", () => {
    expect(titleOf("\n – Goddag! Hvad skulle det være?\nTo rundstykker, tak.")).toBe("Goddag! Hvad skulle det være?");
    expect(titleOf("Der var engang en lille pige, som boede langt ude i en stor skov.")).toBe("Der var engang en lille pige, som boede…");
    expect(titleOf("猫".repeat(60))).toBe("猫".repeat(40) + "…");
    expect(titleOf(" \n… ")).toBe("");
  });
});

describe("lines of a recording", () => {
  /** Each word lasts 0.3 s and follows the one before, unless it says otherwise: "word@seconds". */
  const heard = (text: string, more: Partial<Heard> = {}): Heard[] => {
    let now = 1;
    return text.split(" ").map((w) => {
      const [word, at] = w.split("@");
      const start = at ? Number(at) : now;
      now = start + 0.4;
      return { word, start, end: start + 0.3, ...more };
    });
  };
  const said = (words: Heard[], lang = "da") => linesOf(words, lang).map((l) => l.content);

  it("one per sentence, with its own time and a little air", () => {
    const [a, b] = linesOf(heard("Hej, jeg hedder Sara. Hvad@5 hedder du?"), "da");
    expect(a.content).toBe("Hej, jeg hedder Sara.");
    expect(a.start).toBeCloseTo(0.85);
    expect(a.end).toBeCloseTo(2.8);
    expect(b.start).toBeCloseTo(4.85);
    expect(b.words.map((w) => w.t)).toEqual(["Hvad", "hedder", "du?"]);
  });
  it("the air never reaches into what comes next", () => {
    const [a, b] = linesOf(heard("Nu. Farvel!"), "da");
    expect(a.end).toBeLessThanOrEqual(1.4);
    expect(b.start).toBeGreaterThanOrEqual(1.3);
  });
  it("a long silence ends a line even without a full stop", () => {
    expect(said(heard("jeg ved det ikke@6 endnu"))).toEqual(["jeg ved det", "ikke endnu"]);
  });
  it("a long sentence is cut at the comma closest to the middle", () => {
    expect(said(heard("Ja, det er sandt at jeg gerne vil hjem nu, men min bror vil blive her lidt endnu."))).toEqual(["Ja, det er sandt at jeg gerne vil hjem nu,", "men min bror vil blive her lidt endnu."]);
  });
  it("what isn't words stays out", () => {
    expect(said(heard("[latter] Hej (stille musik). Kom nu! [bifald]"))).toEqual(["Hej Kom nu!"]);
  });
  it("marks the words that weren't heard well", () => {
    const words = heard("Det kan jeg lægge");
    words[3].confidence = 0.4;
    words[2].confidence = 0.95;
    expect(linesOf(words, "da")[0].words.filter((w) => w.unsure).map((w) => w.t)).toEqual(["lægge"]);
  });
  it("without spaces between words, where there are none", () => {
    expect(said(heard("犬 が います。 猫 も います。"), "ja")).toEqual(["犬がいます。", "猫もいます。"]);
  });
});

describe("a recording without the time of each word", () => {
  it("each sentence gets its share, by how long it is", () => {
    const [a, b] = splitSegments([{ start: 10, end: 14, text: " Hej, jeg hedder Sara. Hvad hedder du?" }], "da");
    expect([a.text, b.text]).toEqual(["Hej, jeg hedder Sara.", "Hvad hedder du?"]);
    expect(a.end).toBe(b.start);
    expect(a.end).toBeGreaterThan(11.5);
    expect(a.end).toBeLessThan(13);
  });
  it("one sentence, or none, is left as it came", () => {
    expect(splitSegments([{ start: 0, end: 1, text: " Farvel! " }, { start: 1, end: 2, text: "  " }], "da")).toEqual([{ start: 0, end: 1, text: "Farvel!" }]);
  });
});

it("leaves an opening quote with what it opens", () => {
  expect(splitSentences("犬はこう言いました。「おはよう。元気？」", "ja").map((s) => s.content)).toEqual(["犬はこう言いました。", "「おはよう。", "元気？」"]);
});
