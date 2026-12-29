import { beforeEach, describe, expect, it } from "vitest";
import { cache, keys, optimistic, patchSentence, patchStep, recent } from "@/lib/cache";
import type { TextWithSentences } from "@/lib/types";

beforeEach(() => cache.clear());

describe("changes that show before they are saved", () => {
  const key = ["thing"];

  it("show at once, and stay when saved", async () => {
    cache.setQueryData(key, "old");
    let seen: unknown;
    await optimistic([key], () => cache.setQueryData(key, "new"), async () => { seen = cache.getQueryData(key); });
    expect(seen).toBe("new");
    expect(cache.getQueryData(key)).toBe("new");
  });

  it("go back to how it was when they can't be saved, and say why", async () => {
    cache.setQueryData(key, "old");
    await expect(optimistic([key], () => cache.setQueryData(key, "new"), async () => { throw new Error("no"); })).rejects.toThrow("no");
    expect(cache.getQueryData(key)).toBe("old");
  });
});

describe("what was already seen", () => {
  it("is used while it is recent, and without a connection", async () => {
    let asked = 0;
    const query = { queryKey: ["x"], queryFn: async () => { if (asked++) throw new Error("offline"); return "seen"; } };
    expect(await recent(query, 1000)).toBe("seen");
    expect(await recent(query, 1000)).toBe("seen");
    expect(asked).toBe(1);
    expect(await recent(query, 0)).toBe("seen");
    expect(asked).toBe(2);
  });

  it("is not invented", async () => {
    await expect(recent({ queryKey: ["y"], queryFn: async () => { throw new Error("offline"); } }, 0)).rejects.toThrow("offline");
  });
});

it("a step finished shows in the path, in the list and in the text", () => {
  const of = (whole: object, ...lessons: object[]) => ({ whole, lessons: lessons.map((steps, i) => ({ n: i + 1, steps })) });
  cache.setQueryData([...keys.path, "da"], [{ id: "catalog", textId: "t", progress: of({}) }, { id: "u", textId: "u", progress: of({}) }]);
  cache.setQueryData(keys.own, [{ id: "t", progress: of({ listen: true }) }]);
  cache.setQueryData(keys.steps("t"), of({ listen: true }, {}, {}));
  patchStep("t", "build", 0);
  expect(cache.getQueryData([...keys.path, "da"])).toEqual([{ id: "catalog", textId: "t", progress: of({ build: true }) }, { id: "u", textId: "u", progress: of({}) }]);
  expect(cache.getQueryData(keys.own)).toEqual([{ id: "t", progress: of({ listen: true, build: true }) }]);
  expect(cache.getQueryData(keys.steps("t"))).toEqual(of({ listen: true, build: true }, {}, {}));
  patchStep("t", "listen", 2);
  expect(cache.getQueryData(keys.steps("t"))).toEqual(of({ listen: true, build: true }, {}, { listen: true }));
  // One never asked for stays that way: half an answer would pass for a whole one.
  patchStep("u", "build", 0);
  expect(cache.getQueryData(keys.steps("u"))).toBeUndefined();
});

it("a voice that arrives late is not given to a line written again", () => {
  cache.setQueryData(keys.text("t"), { id: "t", sentences: [{ id: "s", text_id: "t", content: "Hej igen.", audio_path: null }] });
  patchSentence({ id: "s", text_id: "t", content: "Hej." }, { audio_path: "old.mp3" });
  const line = () => cache.getQueryData<TextWithSentences>(keys.text("t"))!.sentences[0];
  expect(line().audio_path).toBeNull();
  patchSentence({ id: "s", text_id: "t", content: "Hej igen." }, { audio_path: "new.mp3" });
  expect(line().audio_path).toBe("new.mp3");
});
