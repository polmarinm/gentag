/**
 * Nothing in here spends money without being told how much it may spend.
 *
 * Every script that calls a paid model asks for --max=<dollars>. While it works,
 * it looks at what the key has really spent, and stops when it gets there. What
 * each run cost stays in content/.cache/spend.csv (npm run spend shows it).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE, ROOT } from "./format.mts";

const LEDGER = join(CACHE, "spend.csv");
const EVERY_MS = 5000;

export class Broke extends Error {}

export function apiKey(): string {
  const file = join(ROOT, ".env.catalog");
  if (existsSync(file)) process.loadEnvFile(file);
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) throw new Broke("No key. Write it in .env.catalog, after OPENROUTER_API_KEY=");
  return key;
}

/** The dollars of --max=…, or null if nobody has said. */
export function maxOf(flags: string[]): number | null {
  const said = flags.find((f) => f.startsWith("--max="))?.slice(6);
  if (said === undefined) return null;
  const max = Number(said);
  if (!(max > 0)) throw new Broke(`--max=${said} is not an amount in dollars`);
  return max;
}

export async function keyUsage(): Promise<{ spent: number; left: number | null }> {
  const res = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${apiKey()}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Broke(`OpenRouter doesn't say what the key has spent (${res.status})`);
  const { data } = await res.json();
  return { spent: data.usage, left: data.limit_remaining ?? null };
}

/** What the whole account has left, which is not the limit of a key. Null if this key may not ask. */
export async function accountLeft(): Promise<number | null> {
  const res = await fetch("https://openrouter.ai/api/v1/credits", { headers: { Authorization: `Bearer ${apiKey()}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) return null;
  const { data } = await res.json();
  return data.total_credits - data.total_usage;
}

export type Budget = { check: () => Promise<void>; close: () => Promise<void> };

/** `usage` can be another one only to test this. */
export async function openBudget(what: string, max: number | null, usage: () => Promise<{ spent: number }> = keyUsage, ledger = LEDGER, every = EVERY_MS): Promise<Budget> {
  if (max === null) throw new Broke("This costs money. Say how much it may spend, in dollars: --max=0.50");
  const before = (await usage()).spent;
  let spent = 0;
  let at = Date.now();
  let looking: Promise<void> | null = null;
  const look = async () => {
    spent = (await usage()).spent - before;
    at = Date.now();
  };
  return {
    /** Goes before every request that costs money. If the spending can't be read, nothing more is spent. */
    async check() {
      if (Date.now() - at >= every) await (looking ??= look().finally(() => (looking = null)));
      if (spent >= max) throw new Broke(`Stopped: $${spent.toFixed(2)} spent, and it could spend $${max.toFixed(2)}. What was done is saved.`);
    },
    async close() {
      await look().catch(() => {});
      mkdirSync(join(ledger, ".."), { recursive: true });
      appendFileSync(ledger, `${new Date().toISOString()},${what.replaceAll(",", " ")},${spent.toFixed(4)}\n`);
      console.log(`Spent: $${spent.toFixed(3)} of $${max.toFixed(2)}`);
    },
  };
}

if (process.argv[1] === import.meta.filename) {
  console.log(existsSync(LEDGER) ? readFileSync(LEDGER, "utf8").trim() : "Nothing written down yet");
  const { spent, left } = await keyUsage();
  console.log(`The key has spent $${spent.toFixed(2)} in all${left === null ? "" : `, and its limit leaves $${left.toFixed(2)}`}`);
  const account = await accountLeft();
  console.log(account === null ? "The account's own balance: see openrouter.ai/settings/credits" : `The account has $${account.toFixed(2)} of balance`);
}
