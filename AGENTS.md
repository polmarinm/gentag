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

## The method comes first

- `docs/METHOD.md` says what Gentag is for, its principles and why each thing exists. Read it before touching how anything is learned, and check every change against it (Pol, 29 December 2026: "the method behind it matters more" than the code). If the two disagree, ask Pol; don't drift.
- **Simplify at the root, not on the surface** (Pol, 29 December 2026). Don't remove a tab or a feature just to have fewer: make it clear why each one is there. Be critical, and ask when something in the method doesn't fit.

## Working with Pol

- **Gentag is a personal project** (Pol, 28 December 2026): for Pol and a few people they invite, not a product open to the public. Don't propose machinery meant for products: CI, commit filters, error services, release branches.
- **Publish each finished fix** without asking: commit and push to `main`, which Vercel deploys. Only once tests, types, lint and build pass; then check the deployment and say what was published. Still ask before an online migration that deletes data, before spending money, and before a big change of direction.
- **The local database holds Pol's real account.** Never reset it, never delete that account, and never run `catalog:import --force`, which overwrites corrections made by hand. New migrations go in with `npx supabase migration up`.
- To try the app, create a throwaway account `trial-…@test.local` on another host (`something.localhost:3000`), so that Pol's session stays open. Delete it afterwards, with its files.
- `npx supabase db push` goes to the local database; the online one needs `--remote`.
- Never open or print the `.env*` files: ask Pol.
- The tour of the interface with the cactus waits until Pol says they are happy with the interface.
- Lasting decisions go in this file, not only in the memory of an agent. It is public: no balances, accounts or personal data.

`scripts/guard.mjs` runs before every command of Claude Code (`.claude/settings.json`). It refuses to erase the local database and asks Pol before anything that spends money. If it stops you, don't look for a way around it.
