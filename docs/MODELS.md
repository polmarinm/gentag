# Which models Gentag uses, and why

All of them through OpenRouter. The defaults are in `src/lib/settings.ts`; each
person can change theirs in Settings. Prices and results are from 26 December
2026, tested in Danish.

| For | Model | Price | Before |
| --- | --- | --- | --- |
| Corrections, translation, "why?", coach, reading photos | `openai/gpt-6-luna` | ≈ $0.0004 each time | `google/gemini-3.8-flash`, ≈ $0.0046 |
| Voice | `microsoft/mai-voice-2.1-flash` | $15 per million characters | `elevenlabs/eleven-flash-v2.5`, $40 |
| Transcription | `openai/whisper-large-v3` | ≈ $0.03 an hour | `openai/whisper-1`, $0.36 |
| Pictures | `meta/muse-image-2` | $0.01 each | `google/gemini-3.1-flash-lite-image`, $0.034 |

Someone who practises often would spend about $0.20 a month (60 questions, 10
pictures, 15 minutes of recordings and a few texts of their own). It is an
estimate, not a measurement.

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

Eight sentences and twelve lone words, transcribed by another model. It says
whether the voice is understood, not whether it sounds Danish.

| Voice | Sentences | Lone words | All the Danish path |
| --- | --- | --- | --- |
| **Microsoft MAI 2.1 Flash, Grant** | 1.00 | 0.94 | $0.87 |
| Microsoft MAI 2.1 Flash, Harper | 0.92 | 0.87 | $0.87 |
| Microsoft MAI 2.1, Harper | 0.99 | 0.87 | $1.28 |
| Gemini 3.8 Flash Lite, Kore | 1.00 | 0.94 | ≈ $0.61 |
| ElevenLabs Flash v2.5, Sarah | 1.00 | 0.89 | $2.33 |
| ElevenLabs v4 Turbo, Sarah | 0.99 | 0.85 | $2.33 |
| Qwen Audio 3.1 Flash, Birk | 0.95 | 0.82 | – |

Chatterbox is almost free, but its Danish can't be understood.

- The 1,800 clips of the Danish path (62 minutes) really cost about $1.50, with
  the repeated ones and the transcription that checks them.
- Each Microsoft voice speaks one language, and there are none for Japanese, Catalan, Greek,
  Ukrainian, Arabic, Hebrew, Persian, Icelandic or Cantonese. Those use
  `elevenlabs/eleven-v4-turbo`.
- It leaves up to a second of silence at the end; the catalog script trims it.
  The clips the app makes for your own texts keep it for now.
- It gives no word timings. They come from the transcription that checks each clip.

## Transcription

Together serves Whisper Large v3 but leaves out the timestamps it is asked for,
so it is excluded. ElevenLabs Scribe v3 understands lone words better (0.96
against 0.90) at seven times the price.

## Pictures

Two scenes, five models. Muse and Gemini followed the scene best; Flux 3 Klein
($0.009) came close; Recraft V4.1 Flash ($0.007) and Hunyuan 3.5 ($0.024) didn't.
