import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { originOf } from "../../src/lib/origin";
import { ROOT } from "./format.mts";

/** To copy it whole: Connect → Session pooler, with the password of the database inside. */
export function databaseUrl(): string {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error("Write SUPABASE_DB_URL in .env.catalog");
  return url;
}

/**
 * The database as its owner. The local one by default; with --remote, the one
 * in .env.catalog (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).
 */
export function owner(remote: boolean) {
  let url: string | undefined;
  let key: string | undefined;
  if (remote) {
    const file = join(ROOT, ".env.catalog");
    if (existsSync(file)) process.loadEnvFile(file);
    [url, key] = [process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY];
    if (!url || !key) throw new Error("Write SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.catalog");
  } else {
    const out = execFileSync("npx", ["supabase", "status", "-o", "env"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const read = (name: string) => new RegExp(`^${name}="?(.*?)"?$`, "m").exec(out)?.[1];
    [url, key] = [read("API_URL"), read("SERVICE_ROLE_KEY")];
    if (!url || !key) throw new Error("The local database is not running. Start it with: npx supabase start");
  }
  url = originOf(url);
  return { url, db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}
