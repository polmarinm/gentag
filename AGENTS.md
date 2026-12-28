<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Money and scope

- **Danish only for now** (Pol, 27 December 2026). Don't prepare, record or fix other languages until Pol says so.
- Trying things out must be free. `npm test`, `npm run test:db` and `npm run dev:free` (the app with a pretend AI) never spend anything: use them for everything except judging what a model really answers.
- Real models are called only by `catalog:voice`, `catalog:prepare` and `catalog:listen`, and only with `--max=<dollars>`. Ask Pol for that amount first, with the estimate they print without `--max`. Don't write loose scripts that call OpenRouter with the development key.
- Before a whole recording, record 20 clips (`--limit=20`) and have Pol listen to them.
- `npm run spend` shows what each run has cost.
- Libraries can be added when they are needed (Pol, 28 December 2026). Before finishing a big change, check that every one in `package.json` is still used, and remove the rest.
