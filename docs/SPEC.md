# Gentag — spec

> *Gentag* (Danish/Norwegian): "repeat".

This describes how Gentag works **today**. The method behind it, and why each thing exists, is in
[METHOD.md](METHOD.md) (in Spanish), which comes first; where it is going and in what order, in [PLAN.md](PLAN.md).

Gentag is a small, open-source language learning web app built for one learner's
method, combining two approaches:

- **The anchor-text method** (Ilis, "How I learnt Norwegian on my own"): soak in small
  pieces of real language until you know them by heart; listen constantly.
- **The memory-engineering method** (Dr. Taylor Jones, Language Jones): break language
  into small chunks, encode them richly (audio, image, mnemonic), review with spaced
  repetition, and measure everything honestly.

The goal is not the perfect method for everyone, but a simple tool that implements
*this* method well, and that others can fork and extend.

## 1. Principles

1. **Texts are the root object.** What you learn comes from a text you studied. The one exception is a loose card, which you add by hand.
2. **Context before card.** A text's chunk cards only enter review after you studied that text once.
3. **You do the encoding.** You write your own mnemonics; the app only renders them
   (image) and voices them (audio). Making the mnemonic *is* part of memorizing.
4. **Grammar is implicit.** No grammar lessons or drills. A "why?" button explains a
   structure on demand only.
5. **Measure honestly.** "Confidence is not competence." Every review is logged.
6. **The LLM coach proposes; you approve.** It never changes settings by itself.
7. **Small and simple.** Do the core loop well; everything else is later.
8. **Nothing you do gets lost.** What you type or answer is kept on the device until the
   database confirms it, with or without a connection.
9. **Real texts only.** The LLM never invents the texts you learn from.
10. **Understood without reading.** Icons, pictures, colour and position say what each
    thing is. Every screen must work with its words turned into Chinese characters.
11. **Within reach of the thumb.** What you touch is at the bottom, big, and always in the
    same place; what you look at is on top. An exercise fits on the screen without scrolling.
12. **Your own clips are the pillar.** Gentag brings simple stories to start with; the value is
    in the scenes, songs and messages each person brings.

## 2. Architecture

- **Next.js (App Router, TypeScript) + Tailwind**, deployed on Vercel. Everything runs in the
  browser: there are no routes of our own on the server.
- **Supabase**: Postgres (with Row Level Security), Auth (email + password), Storage (media).
- **OpenRouter** is the only AI provider, called **directly from the browser** with
  the user's own API key (OpenRouter allows CORS). The key goes with the
  account, encrypted (Supabase Vault, table `ai_keys`), and each browser keeps a copy in
  `localStorage` (`src/lib/keySync.ts`): connected once, it works everywhere. It gets there with a button
  (`src/lib/connect.ts`: their OAuth with PKCE, which proposes a $5 limit) or by typing it.
  Without a key, anything that needs it opens a sheet that says what it is for.
  Everything goes through one function (`ask` in `openrouter.ts`), which waits and tries
  again when they are busy, and notes what it was used for and how it went, never what was said.
  - Chat / JSON: `POST /api/v1/chat/completions` (structured output via `response_format: json_schema`).
  - Images: `POST /api/v1/images` (`b64_json`).
  - Text-to-speech: `POST /api/v1/audio/speech` (bare samples, which the browser trims, levels and compresses).
  - Transcription: `POST /api/v1/audio/transcriptions` (base64 JSON, `elevenlabs/scribe-v3`, which says when each word sounds and how sure it is of it).
- **Scheduling**: FSRS via `ts-fsrs` (MIT). No Anki code (Anki is AGPL).
- **Media**: images made small in the browser (WebP, or JPEG on an iPhone), voices as AAC or Opus, stored in a
  private Supabase Storage bucket under `<user_id>/…`. Recordings are cut and compressed in the phone
  before anything leaves it (`src/lib/cut.ts`, with `mediabunny`, which only loads when there is something to cut).
- **Self-hosting**: anyone can deploy their own copy. On an instance, the **first user
  becomes the owner**; everyone after needs an **invitation**: a link the owner creates in Settings. It can include an
  OpenRouter key with a spending limit, which is kept encrypted (Supabase Vault) and works on any
  device of whoever came with it.
- **Security headers** (`next.config.ts`): the page can only talk to itself, the database and
  OpenRouter, so that a key kept in the browser has nowhere else to go.

### Nothing waits

- **Cache** (`src/lib/cache.ts`, TanStack Query): each screen shows at once what it already knew,
  also from the last visit (IndexedDB), and asks the database behind. It is emptied on signing
  out and with each new version of the app.
- **Changes show first and are saved afterwards** (`optimistic`). What can't be saved goes back to how
  it was, and says why. Changes of the profile go one after the other (`saveProfile` in `AppShell`).
- **The next step is prepared before it is asked for** (`prepareNext` in `src/lib/session.ts`).
- **What your own text lacks is made behind the scenes** (`src/lib/ready.ts`): translation, words and
  voices, each shown as it arrives. A screen that needs a new kind of AI work should go through there.

### Working without a connection

Two mechanisms, for two kinds of work:

- **Outbox** (`src/lib/outbox.ts`, wired in `sync.ts`): answers, undo, practice time,
  finished steps and usage events. Each is written to `localStorage` with an id made on
  the device and sent in order, in the background, retrying on its own. The database
  functions ignore repeats, so resending is always safe. What the database refuses for
  good is set aside in `gentag.rejected.<user>`, never thrown away silently.
- **Drafts** (`useDraft` in `src/lib/drafts.ts`): texts, writings, notes, mnemonics,
  and coach messages stay on the device until they are saved.

The last known profile is cached too, so the app opens without a connection. Reaching
the page itself still needs one.

### Practice time

`usePractice(kind, textId)` counts real practice, not time with the app open: it runs
while you touch, type or answer, and stops 30 seconds after the last sign of life.
While audio plays it runs on its own, up to 10 minutes. It is
stored under the learner's **local** day, which is what streaks and weekly goals use.

## 3. Data model

| Table | Purpose |
|---|---|
| `profiles` | One per user: base and target language (ISO codes), level, weekly goal in minutes, data consent, owner flag, `settings` JSON. |
| `invite_codes` | Codes created by the owner, with remaining uses and, if they include one, a reference to the encrypted AI key. |
| `collections` | Not used any more: your texts are one list. Kept for older data. |
| `texts` | Title, source (paste / photo / video / audio / writing / catalog), media path, whether it is in the path, status (`new` → `studied` → `memorized`). `content` is its sentences joined. |
| `sentences` | **The unit of every text**: content, translation, reading aid, picture and sound. It sounds like its own `audio_path` or like a stretch (`start_s`–`end_s`) of the text's recording. `audio_path_2` is the same read by another voice. Those of the catalog also know when each word sounds. `lesson` is the one it has been given in a long text of yours, and `studied_at` when you first practised it: its cards wait for that. |
| `text_steps` | Which steps of a text are done (listen, understand, build and, if you want, produce and recite), how many times and the best score. `lesson` 0 is the text as a whole. |
| `items` | A chunk: target text, meaning, the text and sentence it comes from (none if it is a loose card), mnemonic, images, audio. |
| `cards` | FSRS state for one direction of an item: `recognition` or `production`. |
| `review_logs` | Every review: rating, previous state, timings, and the card as it was (to undo). |
| `study_sessions` | Every stretch of practice: kind, local day, real seconds, and what was done in it. |
| `recitations` | Not used any more: Gentag no longer records your voice. Kept for older data, and part of what you can download. |
| `writings` | Your writing (saved before it is corrected), its correction, mistakes found. |
| `coach_messages` | Coach chat history, including proposals and whether you accepted them. |
| `events` | Usage log, only with the learner's consent. Can be added to, never changed. |
| `catalog_texts`, `catalog_sentences`, `catalog_items` | Real texts shared by everyone, with source, licence and authors. Learners read what is published; starting one copies it into their own `texts`. Their media lives in the public `catalog` bucket, with paths that start with `catalog/`. They are written in `content/` and published from there: see `content/README.md`. Phrases carry an emoji instead of a picture. When they are recorded again, `refresh_voices` updates the copies already started. |

Anything that touches several rows is one database function, so it is saved whole or not
at all: `record_review`, `undo_review`, `record_practice`, `complete_step`, `save_text`,
`save_items`, `start_catalog_text`. Counting also happens in the database
(`learning_stats`, `practice_days`, `next_new_cards`), because the API returns at most
1000 rows. All of them run as the caller, under Row Level Security.

### Settings (in `profiles.settings`, editable by you or by accepted coach proposals)

They save themselves as you touch them.

- `uiLanguage`: `en` (default) · `es`
- `newCardsPerDay`: unless you change it, it follows your weekly goal (one new card a day for every 18 minutes a week, from 3 to 20). It warns, it doesn't stop you: past it, **Cards** offers ten more and says what they will cost you in reviews
- `mnemonicMode`: when the app *asks* for a mnemonic. `leeches` (cards you keep failing, the default) · `full` (every card) · `off`. The button to write one is always there unless `off`.
- `imageStylePrompt` — appended to every image prompt
- `productionUnlockDays` — a recognition card spawns its production card once its stability passes this (default 3)
- `voices`: who reads what has two voices. `both` in turns (default) · `first` · `second`
- `coachEverySessions` (default 10) and `coachEveryReviews` (default 200)
- `chimes`: the short sounds of the game (on)
- `models`: chat, vision, image, stt, and the two voices (tts, ttsVoice, tts2, ttsVoice2)

## 4. Features

The app is made for a phone held in one hand: a bottom bar with four tabs (**Learn**: the
path; **Cards**: what comes back today and every word you have; **Mine**: what you brought; **Me**), and one big button at the bottom of each exercise. On a
computer it is the same column, centred, and the exercises also work with the keyboard.

### The first time
Five taps and straight into the first lesson: your language, the one you want, how much you
know, what for, and how many minutes a week. Whoever doesn't start from zero can take a
two-minute test, made with sentences from each stretch of the path (the basics in two halves, then the stories by level), which decides where it
starts (`src/lib/placement.ts`). Last comes what is recorded and why, with a clear yes and
no; saying no changes nothing. No key is needed.

### Today
The path of your language: real texts from the catalog, by level, each with a ring that
shows its finished steps. **Start** always knows what comes next, and says it (`src/lib/session.ts`):
up to 12 cards that are due or new, or the next step of the path: one kind of thing per
session. It takes a few minutes and ends with three rings: minutes, exercises, and how many
different kinds of exercise you did today. The path has a fixed order, in three named parts: the basics (everyday phrases), the
stories, and what you brought, oldest first. At the
very end there is an invitation to add something more. What you add never cuts in; it can be taken out from its menu.

Nothing is locked. Any circle opens with a tap, and **Skip**, under the one that comes next, moves
on to the following one. The path goes on from the lesson you are working on, even if you jumped to
it, so nobody is sent back to what they skipped; those stay there, without a tick. Doing something of
yours halfway along the path is a detour: afterwards the path goes on where it was. All of it is one
number, `profiles.path_start` (`src/lib/path.ts`).

### The steps of a text
Every text, yours or Gentag's, is learned in the same three steps, and two more for whoever wants them. The exercises are made from
the text itself (`src/lib/lesson.ts`), with no network and no AI:

1. **Listen**: sentence by sentence, with picture, sound and translation. Tap the
   words with a card to see what they mean and hear them: in a clip, the very moment they are said.
   A translation that isn't there yet is never just a gap: it says it is on its way, or how to get it.
2. **Understand**: hear a sentence and choose its picture or its meaning.
3. **Build**: put the words in order, find the missing one, or choose the sentence.

Behind a line, and never asked for by the path:

4. **Write**: write what you hear. It comes long after understanding it.
5. **By heart**: say it from memory, aloud and to yourself, with the picture as the only help. Then
   you see it, hear it and say if you knew it. Doing it earns the gold star. Nothing is recorded:
   Gentag never asks for the microphone.

An exercise is always laid out the same: what it asks on top, a tall **Continue** at the
bottom and, under it, **Previous** and **Skip**. The sound can always be heard again, also slowly.
In a text from a clip, the clip is seen in every exercise, with two ways to hear it: the
**original**, and a **clear voice** reading what is written. If they don't match, the
transcription is wrong, and a pencil in "Listen" corrects it right there.

What you get wrong comes back at the end of the step, up to three times. If you leave half
way, "Listen" remembers the sentence; the other steps take two minutes and start again.
Finishing "Listen" marks the text **studied** and unlocks its cards.

**A text of yours with more than six sentences goes by lessons** of four to six (`src/lib/split.ts`).
Each is made when it is needed, with the sentences that together bring the fewest words you haven't
met, and then it stays as it is on every device. It has the same three steps, the wrong options come
from the whole text, and only its own cards are unlocked. A lesson can be done again, and the next
one started before finishing the last. The whole text keeps its five steps, and finishing them
also finishes it. In the path it is one circle, whose ring has a piece for each lesson.

### Languages with other letters
- **How each word is read** goes on top of it: our letters, kana (in Japanese) or nothing, with
  one button that changes it everywhere. It is stored in `sentences.reading` as
  `{私|わたし}は{学生|がくせい}です`; for your own texts the AI writes it along with the translation
  (`src/lib/reading.ts`). A word whose reading doesn't match the text goes without help.
- **Learning to read**: the path of Japanese, Korean and Chinese starts with short lessons, letters
  first and then words that only use those letters. They are texts like any other, so they have
  the same steps, cards and voices.
- **Writing without that keyboard**: short words are written by tapping their letters.
- **Without spaces** (Japanese, Chinese, Thai), words are cut by the browser (`src/lib/words.ts`)
  and what you write is compared letter by letter. Writing 私 or わたし is the same, and so
  are simplified and traditional characters.

### The game
Everything is worked out from what you practised (`src/lib/game.ts`); nothing is stored, so
nothing can get out of step.

- **Points** measure effort, not talent: up to one for each real second, only for what you
  answer, and 10 more for a finished step. "I didn't remember" is worth the same as "easy".
- The weekly goal is 1 h 30, 3 h 30 or 7 h of real practice. The **three rings** of the day come from it.
- **Levels** ask for a bit more each time. **Medals** are nine, with three grades, and look at what you really know.
- **Streak**: days in a row. Every seven days earn a shield that saves a lost day.
- There are no lives and nothing is taken away.

### Cards
- Catalog texts bring their cards. For your own, **the LLM picks chunks** (stock
  phrases, clauses, key words), skipping ones you already have. They are added without asking;
  you can add, edit or delete any. On screen they are called **words**, and their session, **review**.
- Each item starts with a **recognition** card (target → meaning). When it's stable, a
  **production** card is added (meaning and picture → recall it → reveal).
- **Loose cards**: in **Cards**, the + adds a word that comes from no text, with one of your photos if
  you want. It goes before the other new ones: you have just chosen it.
- **What is on the front**: a new word goes alone. Once it is learnt, its whole sentence is shown with
  the word marked, if it has one of 14 words or fewer: that is how you will meet it.
- **The collection** (**Cards**): every word of the texts you have studied and the loose ones, to look
  for, hear and change. The bars say how well you know each.
- **Review**: FSRS queue of due cards, then new ones (up to the daily limit: first the loose ones, then
  those of studied texts, in the order you studied them). The sound plays by itself. You think of the
  answer, tap **Check**, and then say if you knew it: **No** / **Yes** / **Very easy**, each with its
  next date, no waiting for the network, and one answer per showing. There are three on purpose:
  with two, what you know too well comes back as often as what you barely knew.
  A card from a clip plays the moment of the scene where the word was said. Go back to the card before and answer something else to correct yourself.
- **Tricks (mnemonics)**: always one tap away. A card failed 4 or more times is a
  **leech**, and there the app asks for one (`mnemonicMode`). In the item editor you write
  it and can have it drawn; you can also have the meaning drawn.
- **"Why?"**: on a card or a correction, ask the LLM for a short explanation in your base
  language.

### Texts
The catalog and yours. Add one by **pasting it**, uploading a **photo** (a vision model
transcribes it), or bringing a **video** or an **audio**:

1. **Cut it**: two handles on a strip of pictures (or of sound), with buttons for the tenths, up to
   3 minutes. **Hide subtitles** leaves out the bottom of the picture, where they would give
   the answer away.
2. **It is made small in the phone**: 480p, 25 pictures a second. Three minutes are some 7 MB, or
   some 16 MB in Safari, which only makes an older kind of video. What was cut off never leaves the phone.
3. **Check it line by line**: the clip next to what was written, the original and a clear voice.
   The words the model was not sure of are pointed out. You can correct, remove, or say "All fine".
4. Its words and translation are prepared while you name it, or while you are already learning it.

Texts are split into sentences, and each one gets its own
two voices (recordings use their own sound, and each sentence knows its place in it).
With too little credit for the good voices, a reserve one reads whole sentences, but never a lone word:
it can't be told the language, and "god" came out in English. The words are tried again each time the app opens.
The text is saved first and opens at once; its translation, an emoji for each sentence, its
words and the voices arrive while you are already in it. What fails is tried again the next time. A title is optional: without one, it is called by how it begins.
Editing a text keeps the voice and translation of every sentence you didn't touch.

A text's page has its steps, **one button that goes on with the next one**, the whole text to play
(also slowly, with or without translation) and, in a second tab, its cards. In yours, a **pencil** next to the sound corrects them: with it
on, tapping a line opens what it says and what it means, and removes it if you want. What you don't
write yourself, the meaning and the voice of what you have changed, comes by itself. The rest is in its menu. Videos add **scene passes**: 1 no subtitles → 2 target-language
subtitles → 3 base-language subtitles → 4 target-language subtitles.

### Extra practice
In **Me**, for when you don't want the path: only cards, writing, or one of the steps, with the
text you have gone longest without practising that way.

### Writing
Write in the target language (e.g. about your day). The LLM returns a corrected version,
a list of mistakes with explanations, and suggested chunks. You can save the corrected
text among your texts (already marked studied) and turn chunks into cards.

### Me and statistics
Your level, your week against your goal, your streak, your medals, the coach and the settings. The statistics
show cards by state, minutes per day, retention, minutes of real practice, texts studied/memorized, leeches,
and retention with versus without a mnemonic.

### Coach
- A chat with an LLM that sees a summary of your metrics and settings.
- A **check-in** is offered (never forced) after `coachEverySessions` sessions or
  `coachEveryReviews` reviews since the last one. It analyzes your data, asks what isn't
  working, and may **propose** setting changes.
- Each proposal shows the change and the reason; nothing applies until you accept it.

### Your account
Change the password or ask for a link if you forgot it, download everything in one file
(`src/lib/account.ts`: the data, the cards as a table, the texts and every recording and
picture), or delete the account, which erases all of it at once.

### Learning from use
Only from those who said yes. `npm run insights` gathers the numbers and what people wrote,
with no names, next to the instructions for an agent that writes a report
(`scripts/insights.md`). It proposes; it changes nothing.

### Words of the interface
All of them live in `src/lib/strings.ts`, in English and Spanish, and a missing translation
doesn't compile. Add `?ui=zz` to any address to turn every word into Chinese characters:
that is how we check that a screen can be used without reading it. `?ui=en` turns it off.

### On the phone's home screen
Gentag can be added to the home screen and opens like an app, without the browser's bars.
On iPhone the installed app keeps its own storage, so you sign in there once more. The icons come from the mascot: `npm run icons`.

Phones only let a page play sound after a tap. There is one shared audio element and one shared
video (`src/lib/sound.ts`) that the first tap unlocks, and from then on exercises play by themselves.

## 5. Out of scope
Reminders and notifications, saying each sentence out loud as an exercise, a library of clips
shared by everyone, background-listening player, app-store apps, Anki import/export, sharing collections
between users, multiple target languages per account, grammar lessons, automatic
coach changes.
