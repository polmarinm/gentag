/**
 * npm run catalog:import -- da
 *
 * Downloads the 40 Global Storybooks in a language, splits them into sentences
 * and pairs each one with its English and Spanish translation, page by page.
 * Writes content/<language>/gsn-*.json without cards. Files that already exist
 * are left alone, because they have been reviewed by hand (--force rewrites them).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { splitSentences } from "../../src/lib/sentences";
import { BASES, CACHE, textPath, writeText, type CatalogSentence, type CatalogText } from "./format.mts";

const lang = process.argv[2];
/** Each country has its own site, with the languages spoken there. */
const SITES: Record<string, { site: string; home: string }> = { ja: { site: "japan", home: "ja" } };
const { site, home } = SITES[lang] ?? { site: "danmark", home: "da" };
const SITE = `https://global-asp.github.io/storybooks-${site}`;
const force = process.argv.includes("--force");
if (!lang || lang.startsWith("-")) throw new Error("Usage: npm run catalog:import -- <language code>");

async function page(l: string, id: string): Promise<string | null> {
  const file = join(CACHE, "gsn", ...(site === "danmark" ? [] : [site]), l, `${id}.html`);
  if (existsSync(file)) return readFileSync(file, "utf8");
  const res = await fetch(`${SITE}/stories/${l}/${id}/`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${l}/${id}: ${res.status}`);
  const html = await res.text();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return html;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", apos: "'" };
const clean = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?)?(\w+);/g, (all, num, name) =>
      num ? String.fromCodePoint(parseInt(name, num === "#x" ? 16 : 10)) : (ENTITIES[name] ?? all),
    )
    .replace(/\s+/g, " ")
    .trim();

function parse(html: string) {
  const pages = [...html.matchAll(/<div id="text(\d+)".*?src="([^"]+)".*?level\d-txt def">(.*?)<\/div>/gs)].map((m) => ({
    page: Number(m[1]),
    image: /(\d{4}\/\w+)\.jpg/.exec(m[2])![1],
    text: clean(m[3]),
  }));
  const credit = (label: string) => clean(new RegExp(`(?:${label}):</span>(.*?)</h5>`, "s").exec(html)?.[1] ?? "");
  const license = /creativecommons\.org\/licenses\/([a-z-]+)\/([\d.]+)/.exec(html)!;
  return {
    pages,
    title: clean(/<h1><span class="def">(.*?)<\/span>/s.exec(html)![1]),
    level: Number(/level(\d)-txt/.exec(html)![1]),
    license: `CC ${license[1].toUpperCase()} ${license[2]}`,
    author: credit("Skrevet af|作者"),
    illustrator: credit("Illustreret af|絵"),
    translator: credit("Oversat af|翻訳"),
  };
}

/** Pairs n sentences with m translations by length, joining neighbours when m > n. */
function align(target: string[], other: string[]): { parts: string[]; sure: boolean } {
  const n = target.length;
  const m = other.length;
  if (n === m) {
    const ratio = other.join("").length / Math.max(1, target.join("").length);
    const sure = target.every((t, i) => Math.abs(Math.log((other[i].length + 8) / (t.length * ratio + 8))) < 0.75);
    return { parts: other, sure };
  }
  if (m < n) return { parts: target.map((_, i) => other[i] ?? ""), sure: false };
  const ratio = other.join(" ").length / target.join(" ").length;
  const memo = new Map<string, { cost: number; cut: number }>();
  const best = (i: number, j: number): { cost: number; cut: number } => {
    if (i === n) return { cost: j === m ? 0 : Infinity, cut: j };
    const key = `${i},${j}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let out = { cost: Infinity, cut: j + 1 };
    for (let k = j + 1; k <= m - (n - i - 1); k++) {
      const len = other.slice(j, k).join(" ").length;
      const cost = Math.log((len + 8) / (target[i].length * ratio + 8)) ** 2 + best(i + 1, k).cost;
      if (cost < out.cost) out = { cost, cut: k };
    }
    memo.set(key, out);
    return out;
  };
  const parts: string[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const { cut } = best(i, j);
    parts.push(other.slice(j, cut).join(" "));
    j = cut;
  }
  return { parts, sure: false };
}

const index = await (await fetch(`${SITE}/`)).text();
const ids = [...new Set([...index.matchAll(new RegExp(`stories/${home}/(\\d{4})/`, "g"))].map((m) => m[1]))].sort();
let written = 0;
const review: string[] = [];
for (const id of ids) {
  const slug = `gsn-${id}`;
  if (existsSync(textPath(lang, slug)) && !force) continue;
  const [target, ...bases] = await Promise.all([lang, ...BASES].map((l) => page(l, id)));
  if (!target) {
    console.log(`${id}: not available in ${lang}`);
    continue;
  }
  const story = parse(target);
  const others = bases.map((h) => (h ? parse(h) : null));
  const sentences: CatalogSentence[] = [];
  story.pages.forEach((p, k) => {
    const split = splitSentences(p.text, lang).map((s) => s.content);
    const pairs = BASES.map((b, i) => align(split, splitSentences(others[i]?.pages[k]?.text ?? "", b).map((s) => s.content)));
    split.forEach((text, i) =>
      sentences.push({ page: p.page, text, en: pairs[0].parts[i] ?? "", es: pairs[1].parts[i] ?? "", image: p.image }),
    );
    if (pairs.some((x) => !x.sure)) review.push(`${slug} p${p.page}`);
  });
  const text: CatalogText = {
    slug,
    kind: "story",
    level: story.level,
    title: story.title,
    titles: { en: others[0]?.title ?? "", es: others[1]?.title ?? "" },
    cover: `${id}/01`,
    source: "Global Storybooks, from African Storybook",
    source_url: `${SITE}/stories/${lang}/${id}/`,
    license: story.license,
    credits: { author: story.author, illustrator: story.illustrator, translator: story.translator, translator_es: others[1]?.translator ?? "" },
    sentences,
    items: [],
  };
  writeText(lang, text);
  written++;
}
console.log(`${written} stories written. Pages to review by hand (${review.length}):\n${review.join("\n")}`);
