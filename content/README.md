# The catalog

The texts Gentag offers everyone, one folder per language and one file per text,
in the order of `_path.json`. The app never reads these files: they are checked
here, by hand, and then published to the database.

## Where they come from

| Texts | Source | License |
| --- | --- | --- |
| `gsn-*` | [Global Storybooks](https://globalstorybooks.net), from [African Storybook](https://www.africanstorybook.org), with its pictures | CC BY or CC BY-NC, in each file |
| `phrases-*` | [Wikivoyage](https://en.wikivoyage.org/wiki/Danish_phrasebook) and [Tatoeba](https://tatoeba.org); each phrase says which in `from` | CC BY-SA 4.0 · CC BY 2.0 FR |

No text is written by an AI. Spelling mistakes in the originals and translations
that said something else have been corrected, and every file says so in `credits`.
The app shows the credits under each text.

The stories marked CC BY-NC can't be used to make money.

## What a file holds

- `sentences`: the text (`text`), its translations (`en`, `es`), its page, and a
  picture (`image`) or an emoji.
- `items`: the cards. `s` is the sentence they come from, and `text` must appear
  in it as it is written. A card is taught only once in the whole path.

`npm test` checks all of this.

## Adding a language

```bash
npm run catalog:import -- nb     # the 40 stories, split and paired with their translations
```

Then, by hand: go through the pages it lists, choose the cards, write the
`phrases-*` files and put everything in order in `_path.json`. `npm test` says
what is missing.

```bash
npm run catalog:voice -- nb --sample=nb-NO-Harper:MAI-Voice-2.1-Flash   # hear other voices, if you want
npm run catalog:voice -- nb       # record and check every sentence and card
npm run catalog:publish -- nb     # local database; --remote for the real one
```

Recording needs `ffmpeg` and an OpenRouter key in `.env.catalog` (git ignores
it and the app never loads it):

```
OPENROUTER_API_KEY=
```

`catalog:voice` transcribes each clip and compares it with the text. What it
can't understand after three attempts is listed for someone to listen to. The voice of each language is in
`src/lib/settings.ts`, and the reasons for each model in [docs/MODELS.md](../docs/MODELS.md).
