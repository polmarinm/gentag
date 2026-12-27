/**
 * npm run backup [-- --remote]
 *
 * Copies to backups/ all the data (accounts included, with their passwords
 * scrambled) and the files people have uploaded. The free plan of Supabase makes
 * no copies. Texts and voices of the catalog are not here: they are in content/.
 *
 * What someone deletes stays here for 30 days, as the data notice says, and then
 * it goes. To bring it back: npm run restore.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { databaseUrl, owner } from "./catalog/database.mts";

const DAYS = 30;
const PAGE = 1000;
const AT_ONCE = 8;
const remote = process.argv.includes("--remote");
const { url, db } = owner(remote);
const home = join("backups", new URL(url).hostname);
const media = join(home, "media");
mkdirSync(media, { recursive: true, mode: 0o700 });
const old = Date.now() - DAYS * 86400_000;

// ── The data
const stamp = new Date().toLocaleString("sv-SE").slice(0, 16).replace(" ", "_").replace(":", "");
const sql = join(home, `data-${stamp}.sql`);
execFileSync("npx", ["supabase", "db", "dump", ...(remote ? [`--remote=${databaseUrl()}`] : []), "--data-only", "-x", "storage.buckets,storage.objects", "-f", sql], { stdio: ["ignore", "ignore", "pipe"] });
if (!/^INSERT INTO "auth"\."users"/m.test(readFileSync(sql, "utf8"))) throw new Error(`${sql} has no accounts in it: this copy is no good`);
for (const f of readdirSync(home)) if (/^data-.*\.sql$/.test(f) && statSync(join(home, f)).mtimeMs < old) rmSync(join(home, f));

// ── The files. Each one has its own name for ever, so only the new ones are brought.
async function filesIn(folder: string): Promise<string[]> {
  const all: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage.from("media").list(folder, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    for (const f of data) {
      const path = folder ? `${folder}/${f.name}` : f.name;
      if (f.id) all.push(path);
      else all.push(...(await filesIn(path)));
    }
    if (data.length < PAGE) return all;
  }
}
const there = await filesIn("");
const queue = there.filter((f) => !existsSync(join(media, f)));
const fresh = queue.length;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let f = queue.shift(); f; f = queue.shift()) {
    const { data, error } = await db.storage.from("media").download(f);
    if (error) throw new Error(`${f}: ${error.message}`);
    mkdirSync(dirname(join(media, f)), { recursive: true });
    writeFileSync(join(media, f), Buffer.from(await data.arrayBuffer()));
  }
}));

// ── What they have deleted: noted the first time it is missing, and gone a month later.
const list = join(home, "deleted.json");
const missing: Record<string, number> = existsSync(list) ? JSON.parse(readFileSync(list, "utf8")) : {};
const now = new Set(there);
const here = readdirSync(media, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(media.length + 1));
const next: Record<string, number> = {};
let erased = 0;
for (const f of here) {
  if (now.has(f)) continue;
  const since = missing[f] ?? Date.now();
  if (since < old) {
    rmSync(join(media, f));
    erased++;
  } else next[f] = since;
}
writeFileSync(list, JSON.stringify(next));
console.log(`${sql} (${(statSync(sql).size / 1e6).toFixed(1)} MB), ${there.length} files (${fresh} new${erased ? `, ${erased} erased for good` : ""})`);
