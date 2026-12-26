# Gentag

> *Gentag* (Danish/Norwegian): "repeat".

A small, open-source language learning web app. You learn from **texts you choose** (a
textbook dialogue, a movie scene, a kids' story), listen and repeat them until you know
them by heart, and turn their chunks into **spaced-repetition cards** that you encode
yourself (audio, image, mnemonic). An LLM corrects your writing, explains the "why?"
on demand, and a **coach** reads your real numbers and proposes setting changes you
approve.

Read [docs/SPEC.md](docs/SPEC.md) for the method and how it works, and
[docs/PLAN.md](docs/PLAN.md) (in Spanish) for what is coming and in what order.

- **Stack:** Next.js (App Router) + Tailwind, Supabase (Postgres + RLS, Auth, Storage), FSRS via [`ts-fsrs`](https://github.com/open-spaced-repetition/ts-fsrs).
- **AI:** [OpenRouter](https://openrouter.ai), called straight from the browser with each
  user's own key (chat, images, text-to-speech, Whisper transcription). The key stays in
  the browser's `localStorage`; it never reaches the database or a server of ours.
- **No backend code:** the whole app runs client-side against Supabase, protected by Row Level Security.

## Run it locally

You need Node 20+, and Docker for the local Supabase (Docker Desktop, or
[Colima](https://github.com/abiosoft/colima) on macOS: `colima start --disk 40`).

```bash
npm install
npx supabase start          # starts Postgres, Auth, Storage locally and applies supabase/migrations
```

`supabase start` prints an **API URL** and an **anon key**. Put them in `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key from supabase start>
```

Then:

```bash
npm run dev                 # http://localhost:3000
```

To try it on a phone or for a long time, `npm run build && npm start` is faster and steadier.

Supabase Studio (to browse the database) is at http://127.0.0.1:54323.
`npx supabase db reset` wipes the local database and re-applies the migrations.

## Tests

```bash
npm test                    # logic: exercises, reviews, practice time, streaks, sentences, offline queue
npm run test:db             # database functions and permissions, against the local Supabase
```

The stories and phrases everyone learns with live in [content/](content/README.md).
To put them in the local database, without voice: `npm run catalog:publish -- da --silent`.

The database tests refuse to run against anything but your own computer. They create
their own learners and delete them at the end.

## Accounts and invite codes

- The **first account** created on an instance becomes its **owner** and needs no code.
- Everyone after that needs an **invite code**. The owner creates codes in
  **Settings → Invite codes** (each with a number of uses) and shares them with friends.
- Every user connects their **own OpenRouter account** with a button (optional, only for the AI features),
  so friends using your instance don't spend your AI credits. They do share your Supabase storage.

## Deploy (Supabase cloud + Vercel, free tiers)

1. Create a project at [supabase.com](https://supabase.com). Then link it and push the schema:
   ```bash
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
2. In the Supabase dashboard → **Authentication → Providers → Email**, decide whether
   to require email confirmation (local dev has it off).
3. Import the repo in [Vercel](https://vercel.com) and set the two env vars
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (from Supabase →
   Project Settings → API).
4. Open the site and sign up first, so you become the owner.

## Project layout

```
docs/SPEC.md                 the method and how it works today
docs/PLAN.md                 the phases ahead (in Spanish)
supabase/migrations/         database schema, RLS policies, storage bucket, auth triggers
src/lib/                     supabase client, OpenRouter calls, prompts (ai.ts), FSRS (srs.ts), offline queue (outbox.ts), practice time, texts, media
src/components/              app shell, shared UI, exercises (learn/), text study modes (text/), item editor
src/app/                     pages: today, learn (the session), texts, practice, me, items, writing, coach, stats, settings
tests/                       unit tests and database tests
```

Every word of the interface lives in `src/lib/strings.ts`, in English and Spanish. Open any page
with `?ui=zz` to see it in Chinese characters and check that it is understood without reading
(`?ui=en` goes back). `npm run icons` redraws the app icons from the mascot.

All LLM prompts live in `src/lib/ai.ts`. Default models and settings live in `src/lib/settings.ts`.
Users can change models in Settings.

## License

[MIT](LICENSE).
