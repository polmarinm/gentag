import { expect, it } from "vitest";
import { judge } from "../../scripts/guard.mjs";

const decision = (command: string) => judge(command)?.decision ?? null;

it.each([
  "npx supabase db reset",
  "supabase db reset --local --no-seed",
  "cd /x && npx -y supabase@3.6.0 db reset",
  "node_modules/.bin/supabase db reset",
  "npx supabase stop --no-backup",
  "docker volume rm supabase_db_gentag",
  "npm run catalog:import -- da --force",
])("refuses to erase: %s", (c) => expect(decision(c)).toBe("deny"));

it.each([
  "npm run catalog:voice -- da --max=0.50 --limit=20",
  "npx tsx scripts/catalog/listen.mts da a.mp3 b.txt \"--max=1\"",
])("asks before spending: %s", (c) => expect(decision(c)).toBe("ask"));

it.each([
  "npm run catalog:voice -- da",
  "npx supabase migration up",
  "npx supabase stop",
  "npm run test:db",
  "rg 'supabase db reset' docs",
  "git commit -m \"Never run supabase db reset; nor catalog:voice --max=1\"",
])("lets through: %s", (c) => expect(decision(c)).toBeNull());
