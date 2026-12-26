# Gentag — spec

> *Gentag* (Danish/Norwegian): "repeat".

This describes how Gentag works **today**. Where it is going (first steps for beginners,
the game, more languages) and in what order is in [PLAN.md](PLAN.md).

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

1. **Texts are the root object.** Everything you learn comes from a text you studied.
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

## 2. Architecture

- **Next.js (App Router, TypeScript) + Tailwind**, deployed on Vercel.
- **Supabase**: Postgres (with Row Level Security), Auth (email + password), Storage (media).
- **OpenRouter** is the only AI provider, called **directly from the browser** with
  the user's own API key (OpenRouter allows CORS). The key lives in the browser's
  `localStorage` and never touches our server.
  - Chat / JSON: `POST /api/v1/chat/completions` (structured output via `response_format: json_schema`).
  - Images: `POST /api/v1/images` (`b64_json`).
  - Text-to-speech: `POST /api/v1/audio/speech` (`response_format: "mp3"`, raw bytes back).
  - Transcription: `POST /api/v1/audio/transcriptions` (base64 JSON, `openai/whisper-large-v3`, `verbose_json` for segments).
- **Scheduling**: FSRS via `ts-fsrs` (MIT). No Anki code (Anki is AGPL).
- **Media**: images converted to WebP in the browser, audio as MP3/WebM, stored in a
  private Supabase Storage bucket under `<user_id>/…`.
- **Self-hosting**: anyone can deploy their own copy. On an instance, the **first user
  becomes the owner**; everyone after needs an **invite code**, which the owner creates in Settings.

### Working without a connection

Two mechanisms, for two kinds of work:

- **Outbox** (`src/lib/outbox.ts`, wired in `sync.ts`): answers, undo, practice time,
  finished steps and usage events. Each is written to `localStorage` with an id made on
  the device and sent in order, in the background, retrying on its own. The database
  functions ignore repeats, so resending is always safe. What the database refuses for
  good is set aside in `gentag.rejected.<user>`, never thrown away silently.
- **Drafts** (`useDraft` in `src/lib/drafts.ts`): texts, writings, notes, mnemonics,
  suggested chunks and coach messages stay on the device until they are saved.

The last known profile is cached too, so the app opens without a connection. Reaching
the page itself still needs one.

### Practice time

`usePractice(kind, textId)` counts real practice, not time with the app open: it runs
while you touch, type or answer, and stops 30 seconds after the last sign of life.
While audio plays or the microphone records it runs on its own, up to 10 minutes. It is
stored under the learner's **local** day, which is what streaks and weekly goals use.

## 3. Data model

| Table | Purpose |
|---|---|
| `profiles` | One per user: base and target language (ISO codes), level, weekly goal in minutes, data consent, owner flag, `settings` JSON. |
| `invite_codes` | Codes created by the owner, with remaining uses. |
| `collections` | Not used any more: your texts are one list. Kept for older data. |
| `texts` | Title, source (paste / photo / video / audio / writing / catalog), media path, place in the path, status (`new` → `studied` → `memorized`). `content` is its sentences joined. |
| `sentences` | **The unit of every text**: content, translation, reading aid, picture and sound. It sounds like its own `audio_path` or like a stretch (`start_s`–`end_s`) of the text's recording. |
| `text_steps` | Which of the five steps of a text are done (listen, understand, build, produce, recite), how many times and the best score. |
| `items` | A chunk: target text, meaning, the sentence it comes from, mnemonic, images, audio. |
| `cards` | FSRS state for one direction of an item: `recognition` or `production`. |
| `review_logs` | Every review: rating, previous state, timings, and the card as it was (to undo). |
| `study_sessions` | Every stretch of practice: kind, local day, real seconds, points. |
| `recitations` | A recorded recital of a text: transcript, accuracy, word diff. |
| `writings` | Your writing (saved before it is corrected), its correction, mistakes found. |
| `coach_messages` | Coach chat history, including proposals and whether you accepted them. |
| `events` | Usage log, only with the learner's consent. Can be added to, never changed. |
| `catalog_texts`, `catalog_sentences`, `catalog_items` | Real texts shared by everyone, with source, licence and authors. Learners read what is published; starting one copies it into their own `texts`. Their media lives in the public `catalog` bucket, with paths that start with `catalog/`. They are written in `content/` and published from there: see `content/README.md`. Phrases carry an emoji instead of a picture. |

Anything that touches several rows is one database function, so it is saved whole or not
at all: `record_review`, `undo_review`, `record_practice`, `complete_step`, `save_text`,
`save_items`, `start_catalog_text`. Counting also happens in the database
(`learning_stats`, `practice_days`, `next_new_cards`), because the API returns at most
1000 rows. All of them run as the caller, under Row Level Security.

### Settings (in `profiles.settings`, editable by you or by accepted coach proposals)

- `uiLanguage`: `en` (default) · `es`
- `newCardsPerDay`: unless you change it, it follows your weekly goal (one new card a day for every 18 minutes a week, from 3 to 20)
- `mnemonicMode`: when the app *asks* for a mnemonic. `leeches` (cards you keep failing, the default) · `full` (every card) · `off`. The button to write one is always there unless `off`.
- `imageStylePrompt` — appended to every image prompt
- `productionUnlockDays` — a recognition card spawns its production card once its stability passes this (default 3)
- `coachEverySessions` (default 10) and `coachEveryReviews` (default 200)
- `models`: chat, vision, image, tts, ttsVoice, stt

## 4. Features

The app is made for a phone held in one hand: a bottom bar with four tabs (**Today**,
**Texts**, **Practice**, **Me**), and one big button at the bottom of each exercise. On a
computer it is the same column, centred, and the exercises also work with the keyboard.

### Today
The path of your language: real texts from the catalog, by level, each with a ring that
shows its finished steps. **Start** always knows what comes next (`src/lib/session.ts`):
up to 12 cards that are due or new, and then the next step of the path. It takes a few
minutes and ends with what you did. You can also open any text of the path, or skip it
altogether from the other tabs.

### The five steps of a text
Every text, yours or Gentag's, is learned in the same steps. The exercises are made from
the text itself (`src/lib/lesson.ts`), with no network and no AI:

1. **Listen**: sentence by sentence, with picture, sound and translation. Tap the
   words with a card to see what they mean.
2. **Understand**: hear a sentence and choose its picture or its meaning.
3. **Build**: put the words in order, find the missing one, or choose the sentence.
4. **Write and say**: write what you hear, and say it out loud. With a key, what you say is
   transcribed and compared; without one you hear yourself next to the original and you
   decide. "Can't speak now" leaves the spoken ones out.
5. **By heart**: say it from memory with the picture as the only help. It is optional: it
   doesn't hold up the path.

What you get wrong comes back at the end of the step, up to three times. If you leave half
way, "Listen" remembers the sentence; the other steps take two minutes and start again.
Finishing "Listen" marks the text **studied** and unlocks its cards.

### Cards
- Catalog texts bring their cards. For your own, **the LLM proposes chunks** (stock
  phrases, clauses, key words), skipping ones you already have; you tick, edit or drop them.
- Each item starts with a **recognition** card (target → meaning). When it's stable, a
  **production** card is added (meaning and picture → say it aloud → reveal).
- **Review**: FSRS queue of due cards, then new ones (within the daily limit, only from
  studied texts, in the order you studied them). The sound plays by itself. Three answers:
  Again / Good / Easy, each with its next date, no waiting for the network, one answer per
  showing, and an undo button.
- **Tricks (mnemonics)**: always one tap away. A card failed 4 or more times is a
  **leech**, and there the app asks for one (`mnemonicMode`). In the item editor you write
  it and can have it drawn; you can also have the meaning drawn.
- **"Why?"**: on a card or a correction, ask the LLM for a short explanation in your base
  language. Hidden without a key.

### Texts
The catalog and yours. Add one by **pasting it**, uploading a **photo** (a vision model
transcribes it), an **audio** or a **video** (transcribed with Whisper, keeping timestamps;
videos are kept for rewatching). Texts are split into sentences, and each one gets its own
generated voice (recordings keep one sentence per subtitle line and use their own sound).
If some voices fail, the text is saved anyway and a button generates only the missing ones.
Editing a text keeps the voice and translation of every sentence you didn't touch.

A text's page has its five steps, the whole text to play (also slowly, with or without
translation) and its cards. Videos add **scene passes**: 1 no subtitles → 2 target-language
subtitles → 3 base-language subtitles → 4 target-language subtitles. **Recite** records the
whole text from memory and highlights missing or wrong words; at ≥95% accuracy you can mark
the text **memorized**.

### Practice
For when you don't want the path: only cards, writing, or one of the five steps, with the
text you have gone longest without practising that way.

### Writing
Write in the target language (e.g. about your day). The LLM returns a corrected version,
a list of mistakes with explanations, and suggested chunks. You can save the corrected
text among your texts (already marked studied) and turn chunks into cards.

### Me and statistics
Your week against your goal, your streak, what you know, the coach and the settings. The statistics
show cards by state, minutes per day, retention, minutes of real practice, texts studied/memorized, leeches,
and retention with versus without a mnemonic.

### Coach
- A chat with an LLM that sees a summary of your metrics and settings.
- A **check-in** is offered (never forced) after `coachEverySessions` sessions or
  `coachEveryReviews` reviews since the last one. It analyzes your data, asks what isn't
  working, and may **propose** setting changes.
- Each proposal shows the change and the reason; nothing applies until you accept it.

### Words of the interface
All of them live in `src/lib/strings.ts`, in English and Spanish, and a missing translation
doesn't compile. Add `?ui=zz` to any address to turn every word into Chinese characters:
that is how we check that a screen can be used without reading it. `?ui=en` turns it off.

### On the phone's home screen
Gentag can be added to the home screen and opens like an app, without the browser's bars.
On iPhone the installed app keeps its own storage, so you sign in there once more (and
enter your key again, if you use one). The icons come from the mascot: `npm run icons`.

Phones only let a page play sound after a tap. There is one shared audio element
(`src/lib/sound.ts`) that the first tap unlocks, and from then on exercises play by themselves.

## 5. Out of scope
Background-listening player, app-store apps, Anki import/export, sharing collections
between users, multiple target languages per account, grammar lessons, automatic
coach changes.
