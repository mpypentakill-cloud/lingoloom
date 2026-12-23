// Regenerate src/data/voices.json from the accent catalogue (used by generate_audio.py).
// Dependency-free: reads the literal accent(...) calls in src/data/languages.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(resolve(root, 'src/data/languages.ts'), 'utf8');
const pattern = /accent\('([^']+)',\s*'[^']*',\s*'[^']*',\s*'[^']*',\s*'[^']*',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)'\)/g;
const voices = {};
for (const match of source.matchAll(pattern)) {
  voices[match[1]] = { speechLang: match[2], voiceA: match[3], voiceB: match[4] };
}
if (!Object.keys(voices).length) throw new Error('No accent() calls found in src/data/languages.ts');
writeFileSync(resolve(root, 'src/data/voices.json'), `${JSON.stringify(voices, null, 2)}\n`);
console.log(`Wrote ${Object.keys(voices).length} accents to src/data/voices.json`);
