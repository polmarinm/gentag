# Which models Gentag uses, and why

All of them through OpenRouter. The defaults are in `src/lib/settings.ts`; each
person can change theirs in Settings. Prices and results are from 26 December
2026, tested in Danish.

| For | Model | Price | Before |
| --- | --- | --- | --- |
| Corrections, translation, "why?", coach, reading photos | `openai/gpt-6-luna` | ≈ $0.0004 each time | `google/gemini-3.8-flash`, ≈ $0.0046 |
| Voices, of the Danish path and of your own texts | `google/gemini-3.8-flash-tts` and `-flash-lite-tts` | ≈ $16 and $11 per million characters | `microsoft/mai-voice-2.1-flash`, $15 |
| Transcription | `elevenlabs/scribe-v3` | ≈ $0.20 an hour: one cent for three minutes | `openai/whisper-large-v3`, ≈ $0.03 |
| Pictures | `meta/muse-image-2` | $0.01 each | `google/gemini-3.1-flash-lite-image`, $0.034 |

**What a normal day costs**, measured on 27 December with real requests:

| | |
| --- | --- |
| Correcting something you wrote | $0.0003 |
| A "why?" | $0.0002 |
| Checking one thing you say | $0.00003 |
| Reading a photo | $0.0001 |
| A new text of your own: translation, cards and two voices | ≈ $0.01 |
| A drawing | $0.01 |

A day of practice with a couple of questions and a correction stays under half a
cent. Someone who brings two texts a week and draws ten cards a month would spend
some $0.20 a month.

## What building it has cost

The development key had spent $7.59 on 27 December:

| | |
| --- | --- |
| The two Danish voices that are in use, with their checks and second takes | ≈ $2.70 |
| A first Danish voice, replaced because of its "goddag", and trying the app with it | ≈ $1.75 |
| Japanese, Korean and Chinese letters, recorded up to three times (includes retaking a few Danish clips) | ≈ $1.65 |
| One experiment: a model that listens, writing down in phonetics how each voice sounds | $0.96 |
| English, Italian and Japanese stories: translations and cards | $0.29 |
| Comparing models | $0.26 |

The automatic tests never spent anything. What did was recording before having
listened to a sample, and experiments with no limit. That is why:

- `npm run dev:free` opens the app with a pretend AI, which costs nothing
  (`scripts/fake-ai.mts`).
- `catalog:voice` and `catalog:prepare` only say what they would cost until they are
  given `--max=<dollars>`, and stop when the key has spent that much.
- `npm run spend` shows what each run has cost.

## Text

Two rounds of 12 Danish sentences: 18 with a typical learner's mistake and 6
correct ones that had to be left alone. The price is what one task really cost,
thinking included: a cheap model that thinks a lot stops being cheap.

| Model | Mistakes fixed | Correct ones kept | Per task | Seconds |
| --- | --- | --- | --- | --- |
| **GPT-6 Luna** | 18/18 | 6/6 | $0.0004 | 6 |
| Claude Haiku 5.5 | 16/18 | 6/6 | $0.0006 | 5 |
| Gemini 3.1 Flash Lite | 17/18 | 5/6 | $0.0007 | 2 |
| DeepSeek V4.1 Flash | 18/18 | 6/6 | $0.0008 | 14 |
| Gemini 3.8 Flash | 18/18 | 5/6 | $0.0046 | 10 |

One round only: Mistral 5 Flash 8/9, Muse Ember 1.1 8/9, GPT-6.2 Sol 9/9 and
Claude Sonnet 5.6 9/9 (these two at 10–20 times the price of Luna).

## Voice

There are two different jobs here.

### The Danish path: two readers

Everything is read by two voices, a woman and a man, which take turns in the app.

| Reader | Model | Price | Right words, of 32 |
| --- | --- | --- | --- |
| **Kore** (woman) | `google/gemini-3.8-flash-tts` | ≈ $16 per million characters | 31 |
| **Puck** (man) | `google/gemini-3.8-flash-lite-tts` | ≈ $11 | 28 |
| Kore | `google/gemini-3.8-flash-lite-tts` | ≈ $11 | 27 |
| Puck | `google/gemini-3.8-flash-tts` | ≈ $16 | 26 |
| Charon (man) | `google/gemini-3.8-flash-lite-tts` | ≈ $11 | 26 |
| Grant (man), the first one we used | `microsoft/mai-voice-2.1-flash` | $15 | 25 |
| Sara (woman) | the Mac's own voice | free | 25 |

**Why we changed.** Pol noticed that Grant didn't say "goddag" the way Danes do.
Nothing had warned us, because clips were only checked by transcribing them, and
that says whether a word is understood, not whether it is well pronounced.

**How they are compared now.** The same 32 words are read by the seven voices, and
the sound of each word is compared with all the words of the others. A word is
right when what it resembles most is that same word. Grant's "goddag" came 31st of
32: thirty other words sounded more like it. The other six voices came first. He
also failed "godmorgen", "godnat", "døde" and "stadig".

`catalog:voice` now does this with every card and short phrase
(`scripts/catalog/ear.mts`). It costs nothing, because it runs on the computer.

**What it doesn't prove.** They are all synthetic voices, and both readers are
Google's, so a mistake they share would go unnoticed. It takes a Dane to be sure.

- A lone letter of another alphabet comes out as an exclamation, so the lessons that
  teach to read are recited in rows and cut: see [content/README.md](../content/README.md).
- Google lets a new account make some 20 requests a minute to each model, so
  recording everything takes about an hour and a half. With little credit it can
  take longer: OpenRouter asks to wait, and the script waits.
- Google's voices only come as raw sound (`pcm`), about 7 dB louder than Grant.
  The script levels them, trims the silence and saves them as mp3.
- No voice gives word timings. They come from transcribing each sentence.

### Your own texts: the same two readers

The app makes them on the spot with the learner's key (`src/lib/voicing.ts`). The
browser does what the script does with ffmpeg: it trims the silence, levels the
volume and compresses, to AAC in Safari and to Opus in the others, about 5 kB a
sentence (`src/lib/speech.ts`). They speak every language Gentag offers.

OpenRouter sets money aside for each request until it ends, so with little credit
it refuses several at once ("402, in flight"). There are never more than three
going, and the app waits and tries again.

A single request can also be too much ("402, weight_exceeds_budget"): for Google's
voices it may set aside the most they could ever say, up to $0.15 for Kore and
$0.10 for Puck, though a sentence costs a fraction of a cent. The voice request has
no way to lower that. So when Kore doesn't fit the app tries Puck (in clips) and, in
Danish, Grant, who is paid by the letter. What the AI writes is capped at 16,000 tokens.
Recording the catalog needs a balance far above what it will cost, for the same reason: what is set aside for eight clips at once.

This is the older comparison, which only measures whether the voice is understood:
eight sentences and twelve lone words, transcribed by another model.

| Voice | Sentences | Lone words | All the Danish path |
| --- | --- | --- | --- |
| Microsoft MAI 2.1 Flash, Grant | 1.00 | 0.94 | $0.87 |
| Microsoft MAI 2.1 Flash, Harper | 0.92 | 0.87 | $0.87 |
| Microsoft MAI 2.1, Harper | 0.99 | 0.87 | $1.28 |
| Gemini 3.8 Flash Lite, Kore | 1.00 | 0.94 | ≈ $0.61 |
| ElevenLabs Flash v2.5, Sarah | 1.00 | 0.89 | $2.33 |
| ElevenLabs v4 Turbo, Sarah | 0.99 | 0.85 | $2.33 |
| Qwen Audio 3.1 Flash, Birk | 0.95 | 0.82 | – |

Chatterbox is almost free, but its Danish can't be understood.

- Each Microsoft voice speaks one language, and there are none for Japanese, Catalan, Greek,
  Ukrainian, Arabic, Hebrew, Persian, Icelandic or Cantonese.

## Transcription

This is the one that matters most: people learn from what it writes. On 28 December,
31 models heard the same Danish: four minutes of film scenes, with several people, music
and noise, in nine pieces. What counts is how many words come out wrong.

| Model | Words wrong |
| --- | --- |
| **ElevenLabs Scribe v3** | **2.4 %** |
| ElevenLabs Scribe v2, Microsoft MAI Transcribe 2 | 2.9 % |
| Microsoft MAI Transcribe 2.5 | 3.2 % |
| Azure LLM Speech | 5.2 % |
| Voxtral Small Transcribe 3.1 | 5.3 % |
| Deepgram Nova 3 | 5.7 % |
| Google Chirp 3 | 5.8 % |
| GPT Transcribe | 7.4 % |
| AssemblyAI Universal 3.5 Pro | 7.8 % |
| Gemini 3.8 Flash | 8.1 % |
| Hviske v6, made for Danish | 18.1 % |
| Syv Transcribe, made for Danish | 18.6 % |
| Whisper Large v3, the one before | 20.2 % |

Heard in a single request of some three minutes, as the app does it, Scribe v3 gets 2.9 % wrong.
It also says when each word sounds, which is what lets each line play its moment of the clip, and
how sure it is of it. Under 0.7 the app asks you to listen well to that word.

Two things to bear in mind:

- **No Dane has checked the reference.** It was put together from the English subtitles
  a person made, the automatic Danish ones, and what the models heard.
- It is one video. Songs, dialects and phone messages may come out differently.

`npm run catalog:listen` repeats the comparison. The video and what is said in it are not in
the repository, because they belong to whoever made them.

## Pictures

Two scenes, five models. Muse and Gemini followed the scene best; Flux 3 Klein
($0.009) came close; Recraft V4.1 Flash ($0.007) and Hunyuan 3.5 ($0.024) didn't.
