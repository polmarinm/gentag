# The catalog

The texts Gentag offers everyone, one folder per language and one file per text,
in the order of `_path.json`. The app never reads these files: they are checked
here, by hand, and then published to the database.

## Where they come from

| Texts | Source | License |
| --- | --- | --- |
| `gsn-*` | [Global Storybooks](https://globalstorybooks.net), from [African Storybook](https://www.africanstorybook.org), with its pictures | CC BY or CC BY-NC, in each file |
| `phrases-*` | [Wikivoyage](https://en.wikivoyage.org/wiki/Danish_phrasebook) and [Tatoeba](https://tatoeba.org); each phrase says which in `from` | CC BY-SA 4.0 · CC BY 2.0 FR |
| `letters-*` | Lessons that teach to read Japanese, Korean and Chinese: the letters of the language and everyday words that use them, written for Gentag | Apache 2.0 |

No text is written by an AI, except the word lists of `letters-*`, which nobody who
speaks those languages has reviewed yet. Spelling mistakes in the originals and translations
that said something else have been corrected, and every file says so in `credits`.
The app shows the credits under each text.

The stories marked CC BY-NC can't be used to make money.

## What a file holds

- `sentences`: the text (`text`), its translations (`en`, `es`), its page, and a
  picture (`image`) or an emoji.
- `phrases-*` come first in the path: they are the basics. The stories go after all of them.
- `items`: the cards. `s` is the sentence they come from, and `text` must appear
  in it as it is written. A card is taught only once in the whole path.
- `reading`, in languages with other letters: how each word is read, as in
  `{私|わたし}は{学生|がくせい}です`. Kana is turned into our letters by the app.
- In `letters-*`, each letter is a sentence whose translation is its sound, and
  the words after them only use letters already taught. `say` is what the voices
  are given when they would read the letter as something else.

`npm test` checks all of this.

## Adding a language

```bash
npm run catalog:import -- nb     # the 40 stories, split and paired with their translations
```

```bash
npm run catalog:prepare -- nb --max=0.20    # fits the translations to each sentence, chooses cards and puts the stories in order
```

`prepare` asks a model, which never touches the text itself, and checks each answer against it.
The Danish path was done by hand instead, and English, Italian and Japanese with `prepare`.
Then, by hand: go through the pages it lists, look over the cards, write the
`phrases-*` files and put everything in order in `_path.json`. `npm test` says
what is missing.

```bash
npm run catalog:voice -- nb --max=0.10 --sample=nb-NO-Harper:MAI-Voice-2.1-Flash   # hear other voices, if you want
npm run catalog:voice -- nb --max=1 --short   # record and check the cards and the everyday phrases
npm run catalog:voice -- nb --max=3           # and then the sentences of the stories
npm run catalog:publish -- nb     # local database; --remote for the real one
```

Recording needs `ffmpeg` and an OpenRouter key in `.env.catalog` (git ignores
it and the app never loads it):

```
OPENROUTER_API_KEY=
```

Everything is read by two voices (`READERS` in `scripts/catalog/voices.mts`).
Sentences are transcribed and compared with the text. Cards and short phrases are
compared by their sound with the other voice and, on a Mac, with the one it has for
that language: a word that resembles others more than itself is recorded again.
What is still doubtful after three attempts is listed for someone to listen to.

The letters of `letters-*` are not recorded one by one: a voice makes an
exclamation of a lone え ("eh?") and reads は as "hai". Each lesson is recited in a
row, as in class, and cut by its silences (`scripts/catalog/rows.mts`). Two
transcribers listen to each piece, and what counts is how it sounds, however they
write it: 火 and 日 are both right for ひ.

You can stop it at any moment and run it again: it goes on where it was. Publishing
also updates the texts that learners have already started. Lessons without a voice wait: they are not offered, and their place is kept.

Where a learner goes on is a place in the path (`profiles.path_start`), not a lesson: before publishing
another order, look at who has one. The reasons for each
model are in [docs/MODELS.md](../docs/MODELS.md).
