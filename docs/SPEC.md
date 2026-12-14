# Gentag — v1 spec

> *Gentag* (Danish/Norwegian): "repeat".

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
7. **Small and simple.** v1 does the core loop well; everything else is later.

## 2. Architecture

- **Next.js (App Router, TypeScript) + Tailwind**, deployed on Vercel.
- **Supabase**: Postgres (with Row Level Security), Auth (email + password), Storage (media).
- **OpenRouter** is the only AI provider, called **directly from the browser** with
  the user's own API key (OpenRouter allows CORS). The key lives in the browser's
  `localStorage` and never touches our server.
  - Chat / JSON: `POST /api/v1/chat/completions` (structured output via `response_format: json_schema`).
  - Images: `POST /api/v1/images` (`b64_json`).
  - Text-to-speech: `POST /api/v1/audio/speech` (`response_format: "mp3"`, raw bytes back).
  - Transcription: `POST /api/v1/audio/transcriptions` (multipart, `openai/whisper-1`, `verbose_json` for segments).
- **Scheduling**: FSRS via `ts-fsrs` (MIT). No Anki code (Anki is AGPL).
- **Media**: images converted to WebP in the browser, audio as MP3/WebM, stored in a
  private Supabase Storage bucket under `<user_id>/…`.
- **Self-hosting**: anyone can deploy their own copy. On an instance, the **first user
  becomes the owner**; everyone after needs an **invite code**, which the owner creates in Settings.

## 3. Data model

| Table | Purpose |
|---|---|
| `profiles` | One per user: base language, target language, owner flag, `settings` JSON. |
| `invite_codes` | Codes created by the owner, with remaining uses. |
| `collections` | Ordered groups of texts (a textbook, "Skam scenes", "My writing"). |
| `texts` | Title, content, source (paste / photo / video), media path, audio path, timed segments, cached translation, status (`new` → `studied` → `memorized`). |
| `items` | A chunk: target text, meaning, context sentence, mnemonic, meaning image, mnemonic image, audio. Belongs to a text. |
| `cards` | FSRS state for one direction of an item: `recognition` or `production`. |
| `review_logs` | Every review: rating, previous state, timings. |
| `study_sessions` | Every session (review / text / writing / recite) with duration and counts. |
| `recitations` | A recorded recital of a text: transcript, accuracy, word diff. |
| `writings` | Your writing, its correction, mistakes found. |
| `coach_messages` | Coach chat history, including proposals and whether you accepted them. |

### Settings (in `profiles.settings`, editable by you or by accepted coach proposals)

- `newCardsPerDay` (default 15)
- `mnemonicMode`: `full` (every card) · `leeches` (only cards you keep failing) · `off` — default `full`
- `imageStylePrompt` — appended to every image prompt
- `productionUnlockDays` — a recognition card spawns its production card once its stability passes this (default 3)
- `coachEverySessions` (default 10) and `coachEveryReviews` (default 200)
- `models`: chat, vision, image, tts, ttsVoice, stt

## 4. Features (v1)

### Library
Collections of ordered texts. Add a text by **pasting it**, uploading a **photo**
(a vision model transcribes it) or uploading a **video** (kept for rewatching;
the audio is extracted in the browser and transcribed with Whisper, keeping timestamps).
Every text gets a title and generated audio (or its own video audio).

### Text study (Ilis's engine)
On each text page:
- **Read & listen**: text with audio, a translation toggle, and your own pronunciation notes.
- **Scene passes** (videos): 1 no subtitles → 2 target-language subtitles → 3 base-language subtitles → 4 target-language subtitles.
- **Read aloud**: record yourself and compare with the reference audio.
- **Dictation**: hear each sentence, type it, see the differences.
- **Recite**: record the whole text from memory; Whisper transcribes it and the app
  highlights missing or wrong words. At ≥95% accuracy you can mark the text **memorized**.
- Finishing "Read & listen" once marks the text **studied** and unlocks its cards.

### Chunks and cards (Taylor's engine)
- **Extract chunks**: the LLM proposes chunks (stock phrases, clauses, key words),
  skipping ones you already have; you tick, edit or drop them before saving.
- Each item gets audio automatically. In the item editor you **write the mnemonic**,
  then render it as an image; you can also render a meaning image. Both use your image style prompt.
- **Cards**: each item starts with a **recognition** card (target → meaning). When it's
  stable, a **production** card is added (meaning + image → say it aloud → reveal).
- **Review**: FSRS queue of due cards plus new cards (within the daily limit, only from
  studied texts, in collection order). Grade Again / Hard / Good / Easy. A card failed
  4 or more times is a **leech**; with `mnemonicMode = leeches` the app asks for a mnemonic for it.
- **"Why?"**: on any card or correction, ask the LLM for a short explanation in your base language.

### Writing
Write in the target language (e.g. about your day). The LLM returns a corrected version,
a list of mistakes with explanations, and suggested chunks. You can save the corrected
text into the "My writing" collection (already marked studied) and turn chunks into cards.

### Stats
Cards by state, reviews per day, retention, time studied, texts studied/memorized, leeches,
and retention with versus without a mnemonic.

### Coach
- A chat with an LLM that sees a summary of your metrics and settings.
- A **check-in** is offered (never forced) after `coachEverySessions` sessions or
  `coachEveryReviews` reviews since the last one. It analyzes your data, asks what isn't
  working, and may **propose** setting changes.
- Each proposal shows the change and the reason; nothing applies until you accept it.

### Today (optional guided path)
A home page showing the suggested order: due reviews → continue current text → new
cards → writing prompt, plus a coach check-in banner when one is due. Every section is
also reachable on its own from the navigation.

## 5. Out of scope for v1
Background-listening player, mobile app, Anki import/export, sharing collections
between users, multiple target languages per account, grammar lessons, automatic
coach changes.
