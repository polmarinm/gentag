/**
 * npm run catalog:publish -- da [--remote] [--silent]
 *
 * Checks the texts of a language and puts them in the database with their
 * pictures and voices. It can be repeated: it only uploads what is new, and the
 * texts that leave the path stop being offered. It refuses to publish texts with
 * mistakes. Those without voice wait until they are recorded, and their place in the
 * path is kept for them (--silent lets them pass, to try things out).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { language } from "../../src/lib/languages";
import { BASES, CACHE, problems, readPath, readTexts, type ByBase, type CatalogText } from "./format.mts";
import { owner } from "./database.mts";
import { audioFile, clipsOf, readVoices, toSay } from "./voices.mts";

const PICTURES = "https://raw.githubusercontent.com/global-asp/gsn-imagebank/master";
const BUCKET = "catalog";
const AT_ONCE = 8;

const [lang, ...flags] = process.argv.slice(2);
if (!lang || lang.startsWith("-")) throw new Error("Usage: npm run catalog:publish -- <language code>");

const all = readTexts(lang);
const path = readPath(lang);
const voices = readVoices(lang);
const clips = (text: string) => clipsOf(voices, text).filter((c) => existsSync(audioFile(lang, c.file)));

const wrong = problems(all, path, !language(lang).noSpaces);
const isMute = (t: CatalogText) => toSay([t], lang).some((x) => !clips(x.text).length);
const waiting = flags.includes("--silent") ? [] : all.filter(isMute);
const texts = all.filter((t) => !waiting.includes(t));
const mute = texts.filter(isMute).length;
const alone = toSay(texts, lang).filter((x) => clips(x.text).length === 1).length;
if (!texts.length) wrong.push(`there is nothing with a voice in content/${lang}`);
if (wrong.length) {
  console.error(wrong.join("\n"));
  process.exit(1);
}

const { url, db } = owner(flags.includes("--remote"));
function ok<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}

async function inParallel<T>(list: T[], work: (x: T) => Promise<void>) {
  const queue = [...list];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let x = queue.shift(); x !== undefined; x = queue.shift()) await work(x);
  }));
}

/** The names of the files already in a folder of the bucket. */
async function uploaded(folder: string): Promise<Set<string>> {
  const names = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const page = ok(await db.storage.from(BUCKET).list(folder, { limit: 1000, offset }));
    page.forEach((f) => names.add(f.name));
    if (page.length < 1000) return names;
  }
}

async function upload(name: string, body: Buffer, contentType: string) {
  // A year: a file never changes, a new version has a new name.
  ok(await db.storage.from(BUCKET).upload(name, body, { contentType, cacheControl: "31536000", upsert: true }));
}

/** "0009/02" → the picture, as a phone needs it. */
async function picture(id: string): Promise<Buffer> {
  const file = join(CACHE, "pictures", `${id}.webp`);
  if (existsSync(file)) return readFileSync(file);
  const res = await fetch(`${PICTURES}/${id}.jpg`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Picture ${id}: ${res.status}`);
  const webp = await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 960, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, webp);
  return webp;
}
const pictureName = (id: string) => `pictures/${id.replace("/", "-")}.webp`;
const inBucket = (name: string | null | undefined) => (name ? `${BUCKET}/${name}` : null);
/** The two voices of a sentence or a card, as the database wants them. */
const voiced = (text: string) => {
  const [a, b] = clips(text).map((c) => inBucket(`${lang}/${c.file}`));
  return { audio_path: a ?? null, audio_path_2: b ?? null };
};
const timed = (text: string) => {
  const [a, b] = clips(text).map((c) => c.words);
  return { words: a ?? null, words_2: b ?? null };
};
const bases = (x: ByBase) => Object.fromEntries(BASES.map((b) => [b, x[b]]));

async function files() {
  const [pictures, sounds] = await Promise.all([uploaded("pictures"), uploaded(lang)]);
  const ids = [...new Set(texts.flatMap((t) => [t.cover, ...t.sentences.map((s) => s.image)]).filter((x): x is string => !!x))];
  const newPictures = ids.filter((id) => !pictures.has(pictureName(id).split("/")[1]));
  await inParallel(newPictures, async (id) => upload(pictureName(id), await picture(id), "image/webp"));
  const sound = [...new Set(toSay(texts, lang).flatMap((x) => clips(x.text).map((c) => c.file)))].filter((f) => !sounds.has(f));
  await inParallel(sound, (f) => upload(`${lang}/${f}`, readFileSync(audioFile(lang, f)), "audio/mpeg"));
  console.log(`${ids.length} pictures (${newPictures.length} new), ${sound.length} new voices`);
}

/** Hidden until it is complete: nobody starts a text that is half written. */
async function publish(t: CatalogText, position: number) {
  const row = {
    language: lang, slug: t.slug, kind: t.kind, level: t.level, position, title: t.title, titles: bases(t.titles),
    cover_path: t.cover ? inBucket(pictureName(t.cover)) : null, emoji: t.emoji ?? null,
    source: t.source, source_url: t.source_url, license: t.license, credits: t.credits,
  };
  const { id } = ok(await db.from("catalog_texts").upsert(row, { onConflict: "language,slug" }).select("id").single());
  const sentences = ok(await db.from("catalog_sentences").upsert(
    t.sentences.map((s, i) => ({
      text_id: id, position: i, paragraph: s.page, content: s.text, translations: bases(s),
      image_path: s.image ? inBucket(pictureName(s.image)) : null, emoji: s.emoji ?? null, reading: s.reading ?? null,
      ...voiced(s.text), ...timed(s.text),
    })),
    { onConflict: "text_id,position" },
  ).select("id, position"));
  const idAt = new Map(sentences.map((s) => [s.position, s.id]));
  ok(await db.from("catalog_items").upsert(
    t.items.map((it, i) => ({
      text_id: id, sentence_id: idAt.get(it.s), position: i, target: it.text, meanings: bases(it), kind: it.kind, reading: it.reading ?? null,
      ...voiced(it.text),
    })),
    { onConflict: "text_id,position" },
  ).select("id"));
  ok(await db.from("catalog_items").delete().eq("text_id", id).gte("position", t.items.length).select("id"));
  ok(await db.from("catalog_sentences").delete().eq("text_id", id).gte("position", t.sentences.length).select("id"));
  ok(await db.from("catalog_texts").update({ published: true }).eq("id", id).select("id"));
}

await files();
await inParallel(texts, (t) => publish(t, path.indexOf(t.slug) + 1));
// Whoever has already started a text hears the new recordings too.
const renewed = ok(await db.rpc("refresh_voices", { p_language: lang }));
const gone = ok(await db.from("catalog_texts").select("id, slug").eq("language", lang).eq("published", true))
  .filter((t) => !path.includes(t.slug) && !t.slug.startsWith("test-"));
if (gone.length) ok(await db.from("catalog_texts").update({ published: false }).in("id", gone.map((t) => t.id)).select("id"));
console.log(`${texts.length} texts published in ${new URL(url).host}${gone.length ? `, ${gone.length} withdrawn` : ""}${mute ? `, ${mute} without voice` : ""}${alone ? `, ${alone} with only one voice` : ""}. ${renewed} recordings renewed in texts already started.`);
if (waiting.length) console.log(`${waiting.length} wait for their voice (npm run catalog:voice -- ${lang}): ${waiting.map((t) => t.slug).join(", ")}`);
