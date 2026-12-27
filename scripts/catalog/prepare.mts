/**
 * npm run catalog:prepare -- it [--max=0.20] [--only=gsn-0009]
 *
 * What comes after importing stories: pairs each sentence with its part of the
 * translations of its page, chooses the cards, writes how Japanese and the like
 * are read, and puts the stories in the order of the Danish path. The model
 * never touches the text itself, and everything it answers is checked against
 * it. Stories that already have cards are left alone. Without --max it only says
 * what it would cost.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { language } from "../../src/lib/languages";
import { cutReading, makeReading } from "../../src/lib/reading";
import { bare, problems, readPath, readTexts, textPath, writeText, type CatalogItem, type CatalogText } from "./format.mts";
import { apiKey, Broke, maxOf, openBudget } from "./spend.mts";

const MODEL = "openai/gpt-6-luna";
const AT_ONCE = 3;
const MOST = 14;
const EDGES = /^[\p{P}\s]+|[\p{P}\s]+$/gu;
const [lang, ...flags] = process.argv.slice(2);
if (!lang || lang.startsWith("-")) throw new Error("Usage: npm run catalog:prepare -- <language code>");
const only = flags.find((f) => f.startsWith("--only="))?.slice(7);
const { english, reads, noSpaces } = language(lang);

type Answer = {
  sentences: { i: number; en: string; es: string; words?: { text: string; reading: string }[] }[];
  cards: { s: number; text: string; kind: CatalogItem["kind"]; en: string; es: string }[];
};
const str = { type: "string" };
const obj = (properties: Record<string, object>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const list = (items: object) => ({ type: "array", items });
const schema = obj({
  sentences: list(obj({ i: { type: "integer" }, en: str, es: str, ...(reads && { words: list(obj({ text: str, reading: str })) }) })),
  cards: list(obj({ s: { type: "integer" }, text: str, kind: { type: "string", enum: ["word", "phrase", "clause"] }, en: str, es: str })),
});

const system = `You prepare a children's story in ${english} for beginners who speak English or Spanish.
You get its sentences, numbered, with a draft of their English and Spanish translations, split by a program: on a page, a translation may be in the wrong sentence, be missing, or say more or less than the ${english}.
"sentences": every sentence, in order, with the translation of exactly what the ${english} says. Keep the wording of the draft when it is right; move, split or correct it when it isn't. Never empty. Spanish from Spain or neutral, never Latin American only.${lang === "en" ? ' "en" is the sentence itself, unchanged.' : ""}
"cards": 14 to 18 useful chunks to learn, spread over the story: mostly short phrases of 2 to 4 words that are used in everyday life (with their article or preposition), some key words, a few whole short sentences ("clause"). At most two per sentence, and never one inside another. No names of people. Copy "text" exactly as it is written in sentence "s", without cutting words${noSpaces ? " or inflected endings" : ""}. "en" and "es" are what the chunk means in that sentence, as short as the chunk${lang === "en" ? '; "en" is a short explanation in simple English, not the chunk itself' : ""}.${reads ? `\n"words": all the words of the sentence, in order, copied exactly, with particles and endings as separate words, each with its "reading": ${reads}.` : ""}`;

async function ask(t: CatalogText): Promise<Answer> {
  const user = JSON.stringify({ title: t.title, sentences: t.sentences.map((s, i) => ({ i, page: s.page, text: s.text, en: s.en, es: s.es })) });
  for (let attempt = 0; ; attempt++) {
    await budget.check();
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey()}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL, messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_schema", json_schema: { name: "story", strict: true, schema } },
      }),
      signal: AbortSignal.timeout(240_000),
    }).catch(() => null);
    const body = res?.ok ? await res.json() : null;
    try {
      const out = JSON.parse(body.choices[0].message.content) as Answer;
      const complete = t.sentences.every((_, i) => out.sentences.some((s) => s.i === i && s.en.trim() && s.es.trim()));
      if (complete) return out;
    } catch { /* asked again */ }
    if (attempt === 5) throw new Error(`${t.slug}: no good answer (${res?.status ?? "no connection"})`);
    await new Promise((r) => setTimeout(r, 15_000 * (attempt + 1)));
  }
}

const danish = readPath("da").filter((s) => s.startsWith("gsn-"));
const all = readTexts(lang);
const path = [...readPath(lang), ...danish.filter((s) => all.some((t) => t.slug === s) && !readPath(lang).includes(s))];
const todo = all.filter((t) => t.kind === "story" && !t.items.length && (!only || t.slug === only));
const max = maxOf(flags);
if (!todo.length || max === null) {
  console.log(`${todo.length} stories to prepare, about $${(todo.length * 0.0025).toFixed(2)}. To do it: --max=<dollars it may spend>`);
  process.exit(0);
}
const budget = await openBudget(`prepare ${lang}`, max);
const answers = new Map<string, Answer>();
const queue = [...todo];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let t = queue.shift(); t; t = queue.shift()) {
    try { answers.set(t.slug, await ask(t)); } catch (e) {
      console.error(String(e));
      if (e instanceof Broke) queue.length = 0;
    }
  }
}));

// Cards are chosen in the order of the path: a chunk is taught only once.
const taught = new Set(all.flatMap((t) => t.items.map((it) => bare(it.text))));
for (const t of todo.sort((a, b) => path.indexOf(a.slug) - path.indexOf(b.slug))) {
  const a = answers.get(t.slug);
  if (!a) continue;
  t.sentences.forEach((s, i) => {
    const said = a.sentences.find((x) => x.i === i)!;
    s.en = lang === "en" ? s.text : said.en.trim();
    s.es = said.es.trim();
    const reading = said.words && makeReading(s.text, said.words.map((w) => ({ text: w.text.replace(EDGES, ""), reading: w.reading.replace(EDGES, "") })));
    if (reading) s.reading = reading;
  });
  for (const c of a.cards) {
    const text = c.text.trim();
    if (t.items.length === MOST || taught.has(bare(text))) continue;
    // "run" and "run with it" out of the same sentence are the same card twice.
    if (t.items.some((x) => x.s === c.s && (bare(x.text).includes(bare(text)) || bare(text).includes(bare(x.text))))) continue;
    const reading = cutReading(t.sentences[c.s]?.text ?? "", t.sentences[c.s]?.reading, text);
    // A card without reading in Japanese has cut a word in half.
    if (reads && noSpaces && !reading) continue;
    const item: CatalogItem = { s: c.s, text, kind: c.kind, en: c.en.trim(), es: c.es.trim(), ...(reading && { reading }) };
    const others = problems([{ ...t, items: [item, item, item] }], [t.slug], !noSpaces).filter((p) => p.includes("card \"") && !p.includes("already in"));
    if (others.length) continue;
    t.items.push(item);
    taught.add(bare(text));
  }
  t.items.sort((x, y) => x.s - y.s);
  t.credits.changes = "Split into sentences; translations fitted to each sentence and cards chosen with the help of an AI, by Gentag";
  writeText(lang, t);
}
if (!only) writeFileSync(textPath(lang, "_path"), `${JSON.stringify(path, null, 2)}\n`);
const texts = readTexts(lang);
console.log(`${answers.size} of ${todo.length} stories, ${texts.reduce((n, t) => n + t.items.length, 0)} cards in all`);
await budget.close();
if (!only) console.log(problems(texts, JSON.parse(readFileSync(textPath(lang, "_path"), "utf8")), !noSpaces).join("\n") || "Nothing broken");
