// Validate LingoLoom starter content. Run with: node scripts/validate_content.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => JSON.parse(readFileSync(resolve(root, 'src/data', name), 'utf8'));

const languages = {
  en: ['en-US', 'en-GB', 'en-AU', 'en-IE', 'en-IN', 'en-CA', 'en-ZA', 'en-NG'],
  es: ['es-ES', 'es-MX', 'es-AR', 'es-CO'],
  zh: ['zh-CN', 'zh-CN-northeast', 'zh-TW'],
  ja: ['ja-JP', 'ja-JP-kansai'],
  fr: ['fr-FR', 'fr-CA'],
  de: ['de-DE', 'de-AT'],
  ko: ['ko-KR', 'ko-KR-busan'],
  it: ['it-IT', 'it-IT-toscana'],
  pt: ['pt-BR', 'pt-PT'],
};
const artworks = ['cafe', 'train', 'market', 'rain', 'studio', 'city', 'ocean', 'garden', 'moon', 'books', 'tea', 'mountain'];
const topics = ['daily', 'food', 'travel', 'work', 'culture', 'nature', 'technology', 'city', 'health', 'relationships', 'news', 'arts'];
const types = ['video', 'podcast', 'story', 'dialogue', 'news', 'film'];
const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const emotions = ['warm', 'cheerful', 'calm', 'playful', 'empathetic', 'strict', 'dramatic', 'shy', 'curious', 'formal'];
const categories = ['food', 'travel', 'work', 'daily', 'health', 'social', 'culture', 'study'];
const errorCategories = ['grammar', 'vocabulary', 'register', 'spelling', 'pronunciation', 'naturalness'];

let errors = 0;
let warnings = 0;
const fail = (message) => { errors += 1; console.error(`  ✗ ${message}`); };
const warn = (message) => { warnings += 1; console.warn(`  ! ${message}`); };
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isLoc = (v) => v && isText(v.zh) && isText(v.en);
const isId = (v) => typeof v === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);
const unique = (arr, label, check = true) => {
  const seen = new Set();
  for (const item of arr) {
    if (seen.has(item)) fail(`${label}: duplicate id "${item}"`);
    seen.add(item);
  }
  if (check) return seen;
};

let library = [];
try {
  library = read('library.json');
} catch (error) {
  fail(`cannot read library.json: ${error.message}`);
}

console.log(`\nLibrary — ${Array.isArray(library) ? library.length : 0} lessons`);
if (Array.isArray(library)) {
  unique(library.map((l) => l.id), 'lesson');
  const byLang = {};
  const byType = {};
  for (const lesson of library) {
    const at = `lesson ${lesson.id ?? '?'}`;
    if (!isId(lesson.id)) fail(`${at}: bad id`);
    if (!languages[lesson.language]) fail(`${at}: unknown language`);
    if (!languages[lesson.language]?.includes(lesson.accentId)) fail(`${at}: accentId "${lesson.accentId}" not in language`);
    if (!types.includes(lesson.type)) fail(`${at}: bad type`);
    if (!levels.includes(lesson.level)) fail(`${at}: bad level`);
    if (!artworks.includes(lesson.art)) fail(`${at}: bad art`);
    if (!Array.isArray(lesson.topics) || !lesson.topics.length || lesson.topics.some((t) => !topics.includes(t))) fail(`${at}: bad topics`);
    if (!isText(lesson.title) || !isLoc(lesson.subtitle) || !isLoc(lesson.summary)) fail(`${at}: missing title/subtitle/summary`);
    if (!Number.isFinite(lesson.durationMin) || lesson.durationMin < 1 || lesson.durationMin > 15) fail(`${at}: bad durationMin`);
    if (!Array.isArray(lesson.segments) || lesson.segments.length < 5 || lesson.segments.length > 8) fail(`${at}: needs 5–7 segments`);
    let glossaryCount = 0;
    let noteCount = 0;
    for (const [index, segment] of (lesson.segments ?? []).entries()) {
      const st = `${at} segment ${index + 1}`;
      if (!isText(segment.text)) fail(`${st}: empty text`);
      if (!isLoc(segment.translations)) fail(`${st}: translations need zh + en`);
      if (segment.speaker && !['A', 'B'].includes(segment.speaker)) fail(`${st}: speaker must be A or B`);
      if (segment.glossary) {
        for (const [key, value] of Object.entries(segment.glossary)) {
          glossaryCount += 1;
          if (!isLoc(value)) fail(`${st}: glossary "${key}" needs zh + en`);
          if (lesson.language !== 'zh' && key !== key.toLowerCase()) fail(`${st}: glossary key "${key}" should be lowercase`);
          if (lesson.language !== 'zh' && !segment.text.toLowerCase().includes(key.toLowerCase())) warn(`${st}: glossary key "${key}" not in text`);
        }
      }
      if (segment.note) {
        noteCount += 1;
        if (!isLoc(segment.note)) fail(`${st}: note needs zh + en`);
      }
    }
    if (glossaryCount < 2) fail(`${at}: add at least 2 glossary entries`);
    if (glossaryCount > 8) warn(`${at}: ${glossaryCount} glossary entries — keep it curated`);
    if (!Array.isArray(lesson.keyPhrases) || lesson.keyPhrases.length < 2 || lesson.keyPhrases.length > 4) fail(`${at}: needs 2–3 keyPhrases`);
    for (const phrase of lesson.keyPhrases ?? []) {
      if (!isText(phrase.text) || !isLoc(phrase.meaning)) fail(`${at}: bad keyPhrase`);
    }
    byLang[lesson.language] = (byLang[lesson.language] ?? 0) + 1;
    byType[lesson.type] = (byType[lesson.type] ?? 0) + 1;
  }
  if ((byLang.en ?? 0) < 12) fail(`need 12 English lessons, found ${byLang.en ?? 0}`);
  if ((byLang.es ?? 0) < 3) fail(`need 3 Spanish lessons, found ${byLang.es ?? 0}`);
  if ((byLang.zh ?? 0) < 3) fail(`need 3 Chinese lessons, found ${byLang.zh ?? 0}`);
  for (const type of types) if ((byType[type] ?? 0) < 2) warn(`only ${byType[type] ?? 0} lessons of type ${type}`);
  console.log(`  languages: ${JSON.stringify(byLang)} · types: ${JSON.stringify(byType)}`);
}

console.log('\nLexicon');
let lexicon = [];
try {
  lexicon = read('lexicon.json');
  unique(lexicon.map((e) => `${e.language}:${e.word}`), 'lexicon');
  for (const entry of lexicon) {
    if (!isText(entry.word) || !languages[entry.language]) fail(`lexicon ${entry.word}: bad word/language`);
    if (!Array.isArray(entry.senses) || !entry.senses.length) fail(`lexicon ${entry.word}: needs senses`);
    for (const sense of entry.senses ?? []) {
      if (!isText(sense.pos) || !isLoc(sense.definition)) fail(`lexicon ${entry.word}: bad sense`);
      if (sense.exampleTranslation && !isLoc(sense.exampleTranslation)) fail(`lexicon ${entry.word}: bad exampleTranslation`);
    }
  }
  if (lexicon.length < 40) fail(`need at least 40 lexicon entries, found ${lexicon.length}`);
  console.log(`  ${lexicon.length} entries`);
} catch (error) {
  fail(`cannot read lexicon.json: ${error.message}`);
}

console.log('\nPhrasebook');
let phrases = [];
try {
  phrases = read('phrasebook.json');
  unique(phrases.map((p) => p.id), 'phrase');
  for (const phrase of phrases) {
    if (!isId(phrase.id) || !languages[phrase.language] || !isText(phrase.text) || !isLoc(phrase.translations) || !isLoc(phrase.context)) {
      fail(`phrase ${phrase.id ?? '?'}: incomplete`);
    }
  }
  if (phrases.length < 24) fail(`need at least 24 phrases, found ${phrases.length}`);
  console.log(`  ${phrases.length} phrases`);
} catch (error) {
  fail(`cannot read phrasebook.json: ${error.message}`);
}

console.log('\nScenarios');
let scenarios = [];
try {
  scenarios = read('scenarios.json');
  unique(scenarios.map((s) => s.id), 'scenario');
  const byLang = {};
  for (const scenario of scenarios) {
    const at = `scenario ${scenario.id ?? '?'}`;
    if (!isId(scenario.id)) fail(`${at}: bad id`);
    if (!languages[scenario.language]?.includes(scenario.accentId)) fail(`${at}: accent not in language`);
    if (!categories.includes(scenario.category)) fail(`${at}: bad category`);
    if (!levels.includes(scenario.level)) fail(`${at}: bad level`);
    if (!emotions.includes(scenario.defaultEmotion)) fail(`${at}: bad emotion`);
    if (!artworks.includes(scenario.art)) fail(`${at}: bad art`);
    if (!isLoc(scenario.title) || !isLoc(scenario.subtitle) || !isLoc(scenario.description) || !isLoc(scenario.setting) || !isLoc(scenario.mission)) fail(`${at}: missing localized copy`);
    if (!scenario.persona || !isText(scenario.persona.name) || !isLoc(scenario.persona.role) || !isLoc(scenario.persona.bio) || !isText(scenario.persona.avatar)) fail(`${at}: bad persona`);
    if (!isText(scenario.opening?.text) || !isLoc(scenario.opening?.translation)) fail(`${at}: bad opening`);
    if (!Array.isArray(scenario.tasks) || scenario.tasks.length < 3 || scenario.tasks.length > 4) fail(`${at}: needs 3–4 tasks`);
    const taskIds = new Set((scenario.tasks ?? []).map((t) => t.id));
    unique([...taskIds], `${at} task`);
    for (const task of scenario.tasks ?? []) if (!isId(task.id) || !isLoc(task.label)) fail(`${at}: bad task`);
    if (!Array.isArray(scenario.starters) || scenario.starters.length < 3) fail(`${at}: needs 3 starters`);
    for (const starter of scenario.starters ?? []) if (!isText(starter.text)) fail(`${at}: bad starter`);
    if (!Array.isArray(scenario.demo) || scenario.demo.length < 4 || scenario.demo.length > 5) fail(`${at}: needs 4–5 demo turns`);
    const covered = new Set();
    for (const [index, turn] of (scenario.demo ?? []).entries()) {
      const dt = `${at} demo ${index + 1}`;
      if (!isText(turn.user) || !isText(turn.reply) || !isLoc(turn.replyTranslation)) fail(`${dt}: incomplete`);
      if (turn.taskId) {
        if (!taskIds.has(turn.taskId)) fail(`${dt}: unknown taskId "${turn.taskId}"`);
        covered.add(turn.taskId);
      }
      for (const correction of turn.corrections ?? []) {
        if (!isText(correction.wrong) || !isText(correction.correct) || !isLoc(correction.explanation) || !errorCategories.includes(correction.category)) fail(`${dt}: bad correction`);
      }
      for (const chunk of turn.chunks ?? []) {
        if (!isText(chunk.text) || !isLoc(chunk.meaning)) fail(`${dt}: bad chunk`);
      }
    }
    for (const taskId of taskIds) if (!covered.has(taskId)) fail(`${at}: task "${taskId}" is never completed in the demo`);
    byLang[scenario.language] = (byLang[scenario.language] ?? 0) + 1;
  }
  if ((byLang.en ?? 0) < 6) fail(`need 6 English scenarios, found ${byLang.en ?? 0}`);
  if ((byLang.es ?? 0) < 2) fail(`need 2 Spanish scenarios, found ${byLang.es ?? 0}`);
  if ((byLang.zh ?? 0) < 2) fail(`need 2 Chinese scenarios, found ${byLang.zh ?? 0}`);
  console.log(`  ${scenarios.length} scenarios · ${JSON.stringify(byLang)}`);
} catch (error) {
  fail(`cannot read scenarios.json: ${error.message}`);
}

console.log(`\n${errors ? '✗' : '✓'} Content validation: ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
