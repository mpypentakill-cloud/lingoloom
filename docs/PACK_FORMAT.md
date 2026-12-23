# `.lingopack` — offline language pack format (v1)

A `.lingopack` is a plain ZIP archive with a small manifest, structured content
and media. Installed packs make the library, lesson audio, lexicon and demo
scripts usable with no network. Free-form AI conversation and AI translation
still require a model (local Ollama/LM Studio also works offline).

## Archive layout

```
my-pack.lingopack
├── manifest.json        # required — describes the pack
├── data.json            # required for third-party packs; embedded starter content
└── audio/
    ├── <lesson-id>/0.mp3
    ├── <lesson-id>/1.mp3
    └── ...
```

### `manifest.json`

```json
{
  "format": "lingoloom.pack",
  "version": 1,
  "packVersion": "1.0.0",
  "id": "en-starter",
  "name": "English · From Hello to Flow",
  "description": { "zh": "……", "en": "……" },
  "language": "en",
  "createdAt": "2026-12-23T00:00:00.000Z",
  "lessonIds": ["en-windowsill-tomato"],
  "scenarioIds": ["en-cafe-order"],
  "audio": ["audio/en-windowsill-tomato/0.mp3"],
  "license": "CC BY 4.0",
  "author": "LingoLoom",
  "data": { "lessons": [], "lexicon": [], "scenarios": [], "phrases": [] }
}
```

- `format` must be `"lingoloom.pack"`; `version` must be `1`.
- `id` is lowercase `[a-z0-9-]`, 2–61 chars; it namespaces audio keys in
  IndexedDB (`<id>:audio/<lesson>/<n>.mp3`) so packs cannot overwrite each other.
- `name` is shown in the installed manager; `description` supports `zh` + `en`.
- `lessonIds` are the lessons whose audio should be resolved from this pack.
- `audio` lists files present in the ZIP. The reader also scans `audio/*`
  entries directly, so the list is informative.
- `data` may be embedded in the manifest **and/or** in `data.json`; for a
  third-party pack, `data.json` (or `manifest.data`) must include `lessons`
  and/or `scenarios`. Built-in starter packs embed content for portability but
  are recognised by ID and not duplicated into the library.
- `license` / `author` are metadata only; they are displayed in the UI.

### `data.json`

```json
{
  "lessons": [/* Lesson[] — see src/types.ts */],
  "lexicon": [/* LexiconEntry[] */],
  "scenarios": [/* Scenario[] */],
  "phrases": [/* PhraseEntry[] */]
}
```

All shapes are defined in `src/types.ts` and validated by
`scripts/validate_content.mjs` for starter content. For custom packs:

- Lessons need a unique kebab-case `id`, a valid `language`, `accentId` from
  `src/data/languages.ts` (or any string; audio resolution only uses ID/paths),
  `segments[]` with `text` + `translations.zh` + `translations.en`, `keyPhrases`.
- Audio files are expected at `audio/<lesson.id>/<segmentIndex>.mp3` (0-based).
  If a clip is missing, that segment falls back to browser TTS.
- Imported scenarios are merged into the roleplay hub and can carry `demo` turns
  for offline use exactly like the built-in ones.
- Imported lessons appear in the library for their language (12 built-in English
  lessons + imported content). A pack cannot replace a built-in lesson with the
  same ID; duplicates are ignored on merge.

## Size & storage

- Import limit: **96 MB** per file (client-side guard).
- Audio is stored as `Blob`s in IndexedDB database `lingoloom-offline`, store
  `audio`, key `<packId>:<relativePath>`.
- Pack manifests are stored in the same database, store `packs`.
- Installed pack metadata is mirrored in Zustand / localStorage so the UI can
  show installed state without opening IndexedDB.
- Removing a pack deletes its audio blobs and manifest, and removes any custom
  lessons/scenarios/lexicon that carry `packId`. Learner progress, chunks and
  errors are not deleted.
- The app shell (HTML/JS/CSS/fonts) is precached by the service worker; audio
  and pack files use runtime caching on top of IndexedDB.

## Building starter packs

```powershell
# from the repo root (Node 20+)
pnpm build:packs      # scripts/build_packs.mjs
```

`scripts/build_packs.mjs` reads `src/data/packs.json`, the starter content and
the generated clips under `public/audio/`, writes
`public/packs/{en-starter,es-starter,zh-starter}.lingopack` and
`public/packs/index.json` (sizes, checksums, counts).

The starter packs are generated from original content and are committed to the
repo. Their sizes are roughly 4.9 MB / 1.6 MB / 1.5 MB (120 clips total; 9.25 MB
of raw MP3).

## Installing, exporting, importing

- **Library → Offline packs → Install** downloads a starter `.lingopack`,
  reports real download progress, writes audio blobs and registers the pack.
  A toast and installed badge confirm success.
- **Import** accepts `.lingopack` or `.zip` via drag-and-drop, file picker, or
  keyboard (Enter/Space on the dropzone). Invalid archives, missing manifests,
  malformed data and oversized files show inline errors + toast.
- **Export** an installed pack (from the manager) or the current language
  (`Export current language pack`) creates a `.lingopack` on this device. Note:
  export of the current language collects audio from the site cache/download;
  exporting an installed pack works offline because audio comes from IndexedDB.
- **Backup** the learning state (chunks, errors, sessions, progress, settings)
  separately from **Settings → Data & privacy**. Backups omit API keys and
  gateway tokens; existing local keys are preserved on import where possible.
  Importing a backup after importing packs keeps pack metadata; audio blobs
  remain in IndexedDB.

## Security notes

- Packs are data, not code. They are never executed. Text containing HTML is
  rendered as React text (escaped); no `dangerouslySetInnerHTML` is used for
  pack content. Still, only import packs from people you trust.
- A pack's `id` is validated and used as an IndexedDB key prefix; a malicious
  pack with an existing starter pack ID can replace that pack's audio/manifest
  but cannot read other data. Built-in starter IDs are protected from custom
  content merging, but not from reinstall; removing the pack restores clean
  state.
- Pack metadata/license fields are self-declared. The bundled starter packs are
  LingoLoom originals under CC BY 4.0. Third-party packs remain under their
  authors' licenses.

## Example: minimal custom pack

```json
{
  "format": "lingoloom.pack",
  "version": 1,
  "id": "fr-my-first-pack",
  "name": "Mon premier pack",
  "description": { "zh": "我的第一个法语包", "en": "My first French pack" },
  "language": "fr",
  "lessonIds": ["fr-bonjour"],
  "audio": []
}
```

`data.json`:

```json
{
  "lessons": [
    {
      "id": "fr-bonjour",
      "language": "fr",
      "accentId": "fr-FR",
      "type": "dialogue",
      "level": "A1",
      "title": "Bonjour, voisin",
      "subtitle": { "zh": "和邻居打招呼", "en": "Greeting a neighbour" },
      "summary": { "zh": "一段简短的楼道问候。", "en": "A short hallway hello." },
      "durationMin": 2,
      "topics": ["daily"],
      "art": "garden",
      "segments": [
        {
          "speaker": "A",
          "text": "Bonjour ! Vous habitez ici ?",
          "translations": { "zh": "你好！你住这儿吗？", "en": "Hello! Do you live here?" },
          "glossary": { "habitez": { "zh": "居住（vous 形式）", "en": "live (vous form)" } }
        },
        {
          "speaker": "B",
          "text": "Oui, depuis hier. Je m'appelle Lina.",
          "translations": { "zh": "是的，从昨天开始。我叫 Lina。", "en": "Yes, since yesterday. My name is Lina." }
        }
      ],
      "keyPhrases": [
        { "text": "depuis hier", "meaning": { "zh": "从昨天起", "en": "since yesterday" } }
      ]
    }
  ],
  "lexicon": [],
  "scenarios": [],
  "phrases": []
}
```

Zip both JSON files (and optional `audio/fr-bonjour/0.mp3` etc.) into
`fr-my-first-pack.lingopack`; import it from the Offline page. Without audio,
the player will use browser speech fallback for that lesson. French is already
in the language catalogue, so the pack appears in the library when French is the
learning language.
