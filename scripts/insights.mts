/**
 * npm run insights [-- --remote] [--days 90]
 *
 * Gathers how Gentag is used, only by those who said yes and without names, and
 * leaves it ready for an agent to read: open Claude Code here and ask it to
 * follow insights/<date>/PROMPT.md. Nobody has to look at anything by hand.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { owner } from "./catalog/database.mts";
import { withoutNames } from "./names.mts";

const args = process.argv.slice(2);
const days = Number(args[args.indexOf("--days") + 1]) || 90;
const { url, db } = owner(args.includes("--remote"));

const { data, error } = await db.rpc("insights", { p_days: days });
if (error) throw new Error(error.message);
if (!data.people) {
  console.log("Nobody has said yes to the data notice yet: there is nothing to look at.");
  process.exit(0);
}

// The database gives no names, but people may have written their own in a text.
const who: string[] = [];
for (let page = 1; ; page++) {
  const { data: users, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw new Error(error.message);
  for (const u of users.users) who.push(u.email ?? "", String(u.user_metadata?.display_name ?? ""));
  if (users.users.length < 1000) break;
}
const folder = join("insights", new Date().toLocaleDateString("sv-SE"));
mkdirSync(folder, { recursive: true, mode: 0o700 });
writeFileSync(join(folder, "data.json"), withoutNames(JSON.stringify(data, null, 1), who));
writeFileSync(join(folder, "PROMPT.md"), readFileSync("scripts/insights.md", "utf8").replaceAll("{folder}", folder).replaceAll("{days}", String(days)));
console.log(`${new URL(url).host}: ${data.people.length} people, last ${days} days. Ask an agent to follow ${folder}/PROMPT.md`);
