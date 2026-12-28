/**
 * Looks at each command of Claude Code before it runs (.claude/settings.json).
 * It refuses what would erase the local database, where Pol's real account is, and
 * asks Pol before spending money. It is there for slips, not for someone who wants
 * to get around it.
 */
import { pathToFileURL } from "node:url";

/** Where a command starts, with whatever may come before its name. */
const START = String.raw`(?:^|[;&|(\n])\s*(?:\w+=\S*\s+)*(?:npx\s+(?:-\S+\s+)*)?(?:\S*/)?`;
const REST = String.raw`[^;&|\n]*`;
const command = (body) => new RegExp(START + body);

const ERASES = [
  command(String.raw`supabase(?:@\S+)?\s+(?:-\S+\s+)*db\s+reset\b`),
  command(String.raw`supabase(?:@\S+)?\s+${REST}\bstop\b${REST}--no-backup\b`),
  command(String.raw`docker\s+volume\s+(?:rm|remove|prune)\b`),
  command(String.raw`docker\s+system\s+prune\b${REST}--volumes\b`),
];
const OVERWRITES = new RegExp(String.raw`catalog(?::|/)import\S*${REST}--force\b`);
const SPENDS = new RegExp(String.raw`catalog(?::|/)(?:voice|prepare|listen)\b${REST}--max\b`);

/** What is written between quotes is text (a commit message, a search), unless it is a single word. */
const plain = (text) => text.replace(/\\\n/g, " ").replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => (/\s/.test(a ?? b) ? "…" : (a ?? b)));

/** @returns {{ decision: "deny" | "ask", reason: string } | null} */
export function judge(text) {
  const said = plain(text);
  if (ERASES.some((r) => r.test(said)))
    return { decision: "deny", reason: "This erases the local database, where Pol's real account is. For new migrations: npx supabase migration up." };
  if (OVERWRITES.test(said)) return { decision: "deny", reason: "--force overwrites the corrections made by hand in content/." };
  if (SPENDS.test(said)) return { decision: "ask", reason: "This spends real money at OpenRouter, up to what --max says." };
  return null;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const verdict = judge(JSON.parse(input).tool_input?.command ?? "");
  if (verdict)
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: verdict.decision, permissionDecisionReason: verdict.reason } }));
}
