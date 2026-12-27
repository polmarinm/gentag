/**
 * npm run restore -- backups/<site>/data-….sql [--remote]
 *
 * Puts a backup into an EMPTY Gentag: a new project that already has its tables
 * (npx supabase db push --remote) and where nobody has signed up yet. Afterwards, turn the
 * reminders on again (npm run online) and make new invitations if they included
 * a key for the AI: keys are never copied.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { databaseUrl, owner } from "./catalog/database.mts";

const TYPES: Record<string, string> = {
  webp: "image/webp", jpg: "image/jpeg", png: "image/png", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", wav: "audio/wav",
  webm: "video/webm", mp4: "video/mp4", mov: "video/quicktime",
};
const args = process.argv.slice(2);
const sql = args.find((a) => a.endsWith(".sql"));
if (!sql || !existsSync(sql)) throw new Error("Usage: npm run restore -- backups/<site>/data-….sql [--remote]");
const remote = args.includes("--remote");
const { url, db } = owner(remote);
const { data: someone, error } = await db.from("profiles").select("id").limit(1);
if (error) throw new Error(error.message);
if (someone.length) throw new Error(`${new URL(url).host} already has people in it. A backup only goes into an empty Gentag.`);

// psql comes with the local Supabase, inside Docker.
const image = execFileSync("docker", ["images", "--format", "{{.Repository}}:{{.Tag}}"], { encoding: "utf8" }).split("\n").find((i) => /supabase\/postgres:17/.test(i));
if (!image) throw new Error("Start the local Supabase once (npx supabase start): it brings the tool this needs.");
const run = ["-v", "ON_ERROR_STOP=1", "-q", "--single-transaction"];
execFileSync("docker", remote
  ? ["run", "--rm", "-i", "-e", "DB", image, "sh", "-c", `psql "$DB" ${run.join(" ")}`]
  : ["exec", "-i", "supabase_db_gentag", "psql", "-U", "postgres", ...run],
  { input: readFileSync(sql), stdio: ["pipe", "ignore", "inherit"], env: { ...process.env, DB: remote ? databaseUrl() : "" } });

const media = join(dirname(sql), "media");
const files = readdirSync(media, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(media.length + 1));
for (const f of files) {
  const { error } = await db.storage.from("media").upload(f, readFileSync(join(media, f)), { contentType: TYPES[f.split(".").pop() ?? ""], upsert: true });
  if (error) throw new Error(`${f}: ${error.message}`);
}
const { count } = await db.from("profiles").select("id", { count: "exact", head: true });
console.log(`${count} people and ${files.length} files are back in ${new URL(url).host}.`);
