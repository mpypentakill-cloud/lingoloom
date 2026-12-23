# LingoLoom content schema (v1)

All content lives in `src/data/*.json` and is validated by `scripts/validate_content.mjs`.
Read `src/types.ts` for the exact TypeScript shapes. Content must be **original** (no copied
lyrics, film scripts or news articles) and written with care: natural, idiomatic target
language and faithful Chinese + English translations.

## `src/data/library.json` — `Lesson[]`

Required: **18 lessons** total.

- English: **12** — 2 each of `video`, `podcast`, `story`, `dialogue`, `news`, `film`.
- Spanish: **3** — e.g. one `dialogue`, one `story`, one `podcast`.
- Chinese: **3** — e.g. one `dialogue`, one `story`, one `video`.

Requirements:

- IDs: lowercase kebab-case, unique, stable (e.g. `en-cafe-orders`, `zh-teahouse-morning`).
- Levels spread across A1–C1 (mostly A2–B2; at least one A1 and one B1/B2).
- `accentId` must belong to that lesson's language (see `src/data/languages.ts`). English
  lessons should use a mix of `en-GB`, `en-US`, `en-AU`, `en-IE`, `en-IN`, `en-CA`, `en-ZA`, `en-NG`.
- `art` is one of: `cafe`, `train`, `market`, `rain`, `studio`, `city`, `ocean`, `garden`,
  `moon`, `books`, `tea`, `mountain`.
- `topics` is a non-empty subset of: `daily`, `food`, `travel`, `work`, `culture`, `nature`,
  `technology`, `city`, `health`, `relationships`, `news`, `arts`.
- `segments`: **5–7** per lesson. Every segment needs `text`, `translations.zh`,
  `translations.en`. For English lessons, `translations.zh` must be natural Chinese; the
  English translation may be a paraphrase. For Chinese lessons, `translations.en` must be
  natural English; Chinese may be a paraphrase. For Spanish, both should be real translations.
- Dialogue-style types (`dialogue`, `film`, and dialogue-heavy `video`/`story`) should set
  `speaker: "A"` / `"B"` on lines so audio alternates voices. Narrator lines omit `speaker`.
- Each lesson has **2–4 `glossary` entries** spread across segments (not every word). Keys
  are single words/phrases as they appear (lowercase for Latin scripts); values are
  `{ "zh": "...", "en": "..." }` — a **contextual meaning in this line**, not a dictionary dump.
- Add **1–2 `note`** fields total per lesson (grammar, culture or usage tip), both languages.
- `keyPhrases`: **2–3** chunks per lesson with `text`, `meaning` (`{zh,en}`), optional example.
- `durationMin`: 2–6. `featured`: mark 2–3 standout lessons `true`.
- `credit`: `"LingoLoom Original · 原创"` for all.
- `summary` and `subtitle`: both languages, one sentence each.

## `src/data/lexicon.json` — `LexiconEntry[]`

**40–60 entries**: ~28–32 English, ~10 Spanish, ~10 Chinese. Include common words and words
that appear in the library. Each entry: `word`, `language`, optional `phonetic` (IPA or
pinyin), optional `cefr`, `senses` (1–2) with `pos`, `definition: {zh,en}`, optional
`example`, `exampleTranslation: {zh,en}`. Definitions should be learner-friendly.

## `src/data/phrasebook.json` — `PhraseEntry[]`

**24–36 useful travel/everyday phrases**: ~12 English, ~8 Spanish, ~10 Chinese.
Each: `id`, `language`, `text`, `translations: {zh,en}`, `context: {zh,en}`, optional `tags`.
These power the offline translation fallback and review seeds.

## `src/data/scenarios.json` — `Scenario[]`

**10 scenarios**: 6 English, 2 Spanish, 2 Chinese.

- English: café order, hotel check-in, job interview, airport hiccup, pharmacy/doctor,
  dinner with a friend's family (or similar social scene). Spanish: market shopping, tapas bar.
  Chinese: tea house, asking directions / taxi ride.
- Each: 3–4 `tasks` (mission checklist), 3 `starters`, and **4–5 `demo` turns**.
- Every task must be completed by at least one demo turn via `taskId`. `demo[].taskId` must
  reference an existing task. Demo `user` lines should include realistic minor mistakes;
  add 0–2 `corrections` with `wrong`, `correct`, `explanation` (`{zh,en}`), `category` from
  `grammar | vocabulary | register | spelling | pronunciation | naturalness`.
- Add 0–2 `chunks` per demo turn (natural phrases worth stealing), `meaning: {zh,en}`.
- `persona`: `name`, `role` (`{zh,en}`), `bio` (`{zh,en}`), `avatar` (1–2 letters or a short
  emoji-like monogram, e.g. `"M"`). Personas should feel specific and human, not generic.
- `accentId` valid for the language; `defaultEmotion` one of the 10 ids in
  `src/data/catalog.ts`; `category` one of `food|travel|work|daily|health|social|culture|study`;
  `art` from the artwork list; `level` A2–B2; `minutes` 5–12.
- `opening`: first line in the target language + `translation: {zh,en}`. It should sound like
  the persona and invite a reply. `starters` are suggested learner lines in the target
  language (with optional translation).
- Keep everything original and culturally warm; no stereotypes, no real brands, no politics.

## Validation

Run from the repo root:

```powershell
& 'C:\Users\28055\.dsh\dsh-runtimes\dsh-next-primary-runtime\dependencies\node\bin\node.exe' scripts/validate_content.mjs
```

Fix all errors before finishing. Warnings about glossary coverage are fine.
