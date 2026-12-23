// Build downloadable .lingopack archives for each starter language.
// Usage: node scripts/build_packs.mjs
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

const packs = readJson('src/data/packs.json');
const lessons = readJson('src/data/library.json');
const lexicon = readJson('src/data/lexicon.json');
const phrases = readJson('src/data/phrasebook.json');
const scenarios = readJson('src/data/scenarios.json');
const libraryIndex = [];

mkdirSync(resolve(root, 'public/packs'), { recursive: true });

for (const pack of packs) {
  const packLessons = lessons.filter((lesson) => lesson.language === pack.language);
  const lessonIds = packLessons.map((lesson) => lesson.id);
  const packLexicon = lexicon.filter((entry) => entry.language === pack.language);
  const packPhrases = phrases.filter((entry) => entry.language === pack.language);
  const packScenarios = scenarios.filter((entry) => entry.language === pack.language);
  const audio = [];
  const files = {};

  for (const lesson of packLessons) {
    for (let index = 0; index < lesson.segments.length; index += 1) {
      const relative = `audio/${lesson.id}/${index}.mp3`;
      const disk = resolve(root, 'public', relative);
      if (existsSync(disk) && statSync(disk).size > 500) {
        files[relative] = new Uint8Array(readFileSync(disk));
        audio.push(relative);
      } else {
        console.warn(`  ! missing audio for ${lesson.id}/${index}.mp3 (pack will still work with browser TTS fallback)`);
      }
    }
  }

  const data = {
    lessons: packLessons,
    lexicon: packLexicon,
    scenarios: packScenarios,
    phrases: packPhrases,
  };
  const manifest = {
    format: 'lingoloom.pack',
    version: 1,
    packVersion: pack.packVersion ?? '1.0.0',
    id: pack.id,
    name: pack.name.en,
    description: pack.description,
    language: pack.language,
    createdAt: new Date().toISOString(),
    lessonIds,
    scenarioIds: packScenarios.map((scenario) => scenario.id),
    audio,
    data,
    license: pack.license,
    author: pack.author,
  };

  files['manifest.json'] = strToU8(JSON.stringify(manifest));
  files['data.json'] = strToU8(JSON.stringify(data));
  const zipped = zipSync(files, { level: 6 });
  const outPath = resolve(root, 'public/packs', `${pack.id}.lingopack`);
  writeFileSync(outPath, zipped);
  const checksum = createHash('sha256').update(zipped).digest('hex').slice(0, 16);
  const entry = {
    id: pack.id,
    language: pack.language,
    name: pack.name,
    description: pack.description,
    author: pack.author,
    license: pack.license,
    packVersion: pack.packVersion ?? '1.0.0',
    lessonIds,
    audioCount: audio.length,
    lessonCount: packLessons.length,
    durationMin: packLessons.reduce((total, lesson) => total + lesson.durationMin, 0),
    sizeBytes: zipped.byteLength,
    checksum,
    fileName: `${pack.id}.lingopack`,
  };
  libraryIndex.push(entry);
  console.log(`${pack.id}: ${packLessons.length} lessons, ${audio.length} audio clips, ${(zipped.byteLength / 1024 / 1024).toFixed(2)} MB, sha256:${checksum}`);
}

writeFileSync(resolve(root, 'public/packs/index.json'), `${JSON.stringify(libraryIndex, null, 2)}\n`);
console.log(`Wrote ${libraryIndex.length} starter packs to public/packs/`);
