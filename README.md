<p align="center">
  <img src="public/icon-512.png" width="128" alt="The Gentag cactus" />
</p>

<h1 align="center">Gentag</h1>

<p align="center">Learn a language from real texts: listen to them, understand them, make them yours.</p>

*Gentag* is Danish for "repeat". It is a web app for learning a language on your phone, a few
minutes a day, even if you start from zero. You open it, press **Start**, and it knows what
comes next.

It is free, open source and self-hosted: you run your own copy and invite whoever you want.
This is an early version.

## How it works

What you learn comes from a text. Gentag brings children's stories and everyday phrases to
start with, but the point is what you bring: a scene from a film you love, a song, a voice message,
a page of a book. The AI never makes up the texts.

With a video or an audio, you cut the piece you want in the phone, check line by line what
was understood, and learn it while you watch it: with its original sound, or with a clear voice.

Each text is learned in three short steps:

1. **Listen** to it sentence by sentence, with pictures and translation.
2. **Understand** it: hear a sentence and pick what it means.
3. **Build** its sentences by putting the words in order.

If you want more, you can also **write** what you hear, or say it **by heart**.

The words and phrases of a text become cards, and [FSRS](https://github.com/open-spaced-repetition/ts-fsrs)
decides when you see each one again, like in Anki. You can also add loose cards of your own. When a card keeps failing you, Gentag asks you to make up a
trick to remember it, and can draw it for you.

There are points, streaks, daily rings and medals, but no lives, no penalties and no rankings. The
weekly goal is minutes of real practice, not minutes with the app open.

The interface is in English and Spanish, and it is meant to work without reading it: you can turn
all its words into Chinese characters to check that a screen still makes sense.

## What it teaches today

| Language | What is ready |
| --- | --- |
| Danish | A path from zero: 26 lessons with the basics and then 40 illustrated stories |
| English, Italian | On hold until Danish is finished: 40 illustrated stories, still without voices |
| Japanese | Short lessons that teach you to read. 40 illustrated stories are on hold, still without voices |
| Korean, Chinese | Short lessons that teach you to read. After them, you bring your own texts |
| 24 more | No path yet: you bring your own texts |

The texts are translated into English and Spanish, and read by two artificial voices, so that you
don't depend on how one of them says a word. An AI helped to fit
the translations to each sentence and to choose the cards of the English, Italian and Japanese stories.
No native speaker has reviewed the texts or the recordings yet.
**If you speak one of these languages and something sounds wrong, please open an issue.**

Adding a language is mostly careful reading, not code: see [content/README.md](content/README.md).

## AI is optional

The path, the exercises and the cards work without any AI. With your own
[OpenRouter](https://openrouter.ai) account, which you connect with a button, Gentag can also:

- write down what is said in your videos and audios
- correct what you write
- explain why something is said the way it is
- translate and read aloud the texts you bring, and pick their words for you
- draw your memory tricks
- look at your numbers and suggest changes, which you accept or not

An ordinary day of practice costs less than one cent. The models, their prices and how they were
chosen are in [docs/MODELS.md](docs/MODELS.md).

## Your data

- Your OpenRouter key is kept encrypted in the database, so that it works on all your devices,
  with a copy in each browser. Only your account can ask for it.
- Each person can only read their own data, and the database itself enforces it.
- How you use the app is only recorded if you say yes. Your videos, photos, name and
  email are never part of it.
- In Settings you can download everything you have, or delete your account and all that is in it.

## Run it on your computer

You need Node 22.12 or later, and Docker for the local database (Docker Desktop, or
[Colima](https://github.com/abiosoft/colima) on a Mac: `colima start --disk 40`).

```bash
git clone https://github.com/polmarinm/gentag.git
cd gentag
npm install
npx supabase start
```

The last command prints an API URL and an anon key. Put them in a file called `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<the anon key>
```

Load the Danish texts and start the app at [localhost:3000](http://localhost:3000):

```bash
npm run catalog:publish -- da
npm run dev
```

The first account you create becomes the owner of your copy. Everyone after that needs an
invitation, which the owner makes in Settings.

## Put it online

It fits in the free plans of [Supabase](https://supabase.com) and [Vercel](https://vercel.com)
(Vercel's is for personal, non-commercial use).

1. Create a Supabase project and give it the tables. Without `--remote` they go to your local database.
   ```bash
   npx supabase login
   npx supabase link
   npx supabase db push --remote
   ```
2. In Supabase, under *Authentication → Sign In / Providers → Email*, turn off "Confirm email" unless
   you connect your own email service. The built-in one only writes to members of your project, and
   invitations already guard the door.
3. Import the repository in Vercel, with three environment variables: `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the public one) and `NEXT_PUBLIC_CONTACT` (an email for questions
   about the data).
4. Put `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` in `.env.catalog`, then load
   the texts. Git ignores that file: never commit it.
   ```bash
   npm run catalog:publish -- da --remote
   ```
5. In Supabase, under *Authentication → URL Configuration*, write the address of your site.
6. **Sign up right away.** Whoever creates the first account owns the site.

There is a more detailed guide, in Spanish, in [docs/DEPLOY.md](docs/DEPLOY.md).

Looking after it:

| Command | What it does |
| --- | --- |
| `npm run backup` | Copies everything to `backups/` |
| `npm run restore` | Brings a copy back into an empty project |
| `npm run recover` | Makes a link for someone who forgot their password and gets no email |
| `npm run insights` | Gathers how the app is used, without names, so that an agent can write a report |

They work on the local database. Add `-- --remote` for the one online.

## For developers

Next.js, React and Tailwind, with Supabase behind (Postgres, accounts and files). Almost everything
runs in the browser, protected by Row Level Security.

```
src/app/                pages
src/components/         interface, exercises and study modes
src/lib/                everything else: lessons, cards, voices, AI, offline queue
src/lib/strings.ts      every word of the interface, in English and Spanish
src/lib/ai.ts           the prompts
supabase/migrations/    tables, permissions and database functions
content/                the texts everyone learns with, and their recordings
scripts/                recording and publishing texts, backups, reports
```

```bash
npm run dev:free    # the app with a pretend AI: everything can be tried and nothing is spent
npm test            # the logic and the texts
npm run test:db     # the database, against the local one only
npm run lint
```

Add `?ui=zz` to any address to see the interface in Chinese characters, and `?ui=en` to go back.

- [docs/SPEC.md](docs/SPEC.md): the method, and how everything works today
- [docs/PLAN.md](docs/PLAN.md): what is coming (in Spanish)

## Thanks to

- [Global Storybooks](https://globalstorybooks.net) and [African Storybook](https://www.africanstorybook.org),
  for the stories and their pictures. The app names the authors, illustrators and translators of each one.
- [Wikivoyage](https://en.wikivoyage.org/wiki/Danish_phrasebook) and [Tatoeba](https://tatoeba.org),
  for the everyday phrases.

## License

The code and the reading lessons are under the [Apache License 2.0](LICENSE).

The stories and phrases in `content/` are not: each keeps the license of its authors, written in its
file. They are Creative Commons licenses that ask you to name the authors, and **11 of the
40 stories can't be used commercially** (CC BY-NC). If you want to make money with Gentag, take
those out first.
