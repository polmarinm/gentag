/**
 * npm run online                                 makes the keys the first time, in .env.online
 * npm run online -- https://my.site --remote     tells the database where the app is, and checks it
 *
 * What is in .env.online goes into the settings of the site (in Vercel you can
 * paste the whole file). Keep it: with other keys, everyone would have to turn
 * their reminders on again.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { newVapidKeys } from "../src/lib/push";
import { owner } from "./catalog/database.mts";

const FILE = ".env.online";
if (!existsSync(FILE)) {
  const keys = await newVapidKeys();
  writeFileSync(FILE, [
    "# From Supabase: Project Settings → API Keys (the publishable one, never the secret)",
    "NEXT_PUBLIC_SUPABASE_URL=", "NEXT_PUBLIC_SUPABASE_ANON_KEY=", "",
    "# The email people can write to about their data",
    "NEXT_PUBLIC_CONTACT=", "",
    "# Reminders",
    `NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`, `VAPID_PRIVATE_KEY=${keys.privateKey}`, `REMIND_SECRET=${randomBytes(32).toString("base64url")}`, "",
  ].join("\n"), { mode: 0o600 });
  console.log(`${FILE} is ready. Fill in the first lines and paste it into the settings of the site.`);
}

const args = process.argv.slice(2);
const site = args.find((a) => /^https?:/.test(a));
if (site) {
  const { REMIND_SECRET: secret } = parseEnv(readFileSync(FILE, "utf8"));
  const { url, db } = owner(args.includes("--remote"));
  const { error } = await db.rpc("set_reminders", { p_url: site, p_secret: secret });
  if (error) throw new Error(error.message);
  console.log(`${new URL(url).host} will call ${site} every five minutes.`);
  const res = await fetch(new URL("/api/remind", site), { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: '{"list":[]}' });
  console.log(res.ok ? "And the site answers: reminders are ready." : `But the site answers ${res.status}: ${(await res.text()).slice(0, 200)}\nPaste ${FILE} into its settings and publish it again.`);
  if (!res.ok) process.exit(1);
}
