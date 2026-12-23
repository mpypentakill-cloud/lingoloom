import { describe, expect, it } from 'vitest';
import { getLocalLookup, isLookupableToken, normalizeToken, tokenizeLine } from '../../src/lib/dictionary';
import { buildCoachSystem, buildRoleplaySystem, buildTranslateSystem } from '../../src/lib/prompts';
import { EMOTION_MAP, EMOTIONS } from '../../src/data/catalog';
import { getAccent, getLanguage, LANGUAGES } from '../../src/data/languages';
import { PROVIDERS } from '../../src/data/providers';
import type { Scenario } from '../../src/types';
import scenarios from '../../src/data/scenarios.json';

const cafe = (scenarios as Scenario[]).find((scenario) => scenario.id === 'en-cafe-order')!;

describe('language catalogue', () => {
  it('offers multiple accents for every learning language', () => {
    expect(LANGUAGES.length).toBeGreaterThanOrEqual(9);
    for (const language of LANGUAGES) {
      expect(language.accents.length).toBeGreaterThanOrEqual(2);
      for (const accent of language.accents) {
        expect(accent.voiceA).toMatch(/Neural$/);
        expect(accent.voiceB).toMatch(/Neural$/);
        expect(accent.prompt.length).toBeGreaterThan(20);
      }
    }
    expect(getAccent('en', 'en-GB').label.zh).toBe('英式英语');
    expect(getLanguage('zh').nativeName).toBe('中文');
  });

  it('has ten distinct moods with prompts', () => {
    expect(EMOTIONS).toHaveLength(10);
    expect(new Set(EMOTIONS.map((emotion) => emotion.id)).size).toBe(10);
    expect(EMOTION_MAP.dramatic.prompt).toContain('Dramatic');
  });

  it('includes the Ant Digital DTMaaS OpenAI-compatible provider', () => {
    const ant = PROVIDERS.find((provider) => provider.id === 'antdigital');
    expect(PROVIDERS).toHaveLength(16);
    expect(ant?.baseUrl).toBe('https://maas-api.antdigital.com/v1');
    expect(ant?.kind).toBe('openai');
    expect(ant?.region).toBe('cn');
    expect(ant?.models).toEqual(expect.arrayContaining(['qwen3.6-plus', 'lingdt-3.0-flash']));
    expect(ant?.requiresKey).toBe(true);
  });
});

describe('prompts', () => {
  it('puts accent, mood, level and mission into the roleplay system prompt', () => {
    const prompt = buildRoleplaySystem({
      scenario: cafe,
      language: getLanguage('en'),
      emotion: EMOTION_MAP.playful,
      accentId: 'en-GB',
      level: 'B1',
      uiLocale: 'zh',
      correctionStyle: 'gentle',
    });
    expect(prompt).toContain('Tilly');
    expect(prompt).toContain('British');
    expect(prompt).toContain('Playful');
    expect(prompt).toContain('CEFR B1');
    expect(prompt).toContain('order-drink');
    expect(prompt).toContain('Reply ONLY in English');
    expect(prompt).toContain('natural recasts');
  });

  it('requests strict JSON and lists all mission task ids for the coach', () => {
    const prompt = buildCoachSystem({
      scenario: cafe,
      language: getLanguage('en'),
      uiLocale: 'zh',
      level: 'A2',
      accentId: 'en-AU',
      emotion: EMOTION_MAP.cheerful,
    });
    expect(prompt).toContain('"completedTaskIds"');
    expect(prompt).toContain('"corrections"');
    for (const task of cafe.tasks) expect(prompt).toContain(task.id);
    expect(prompt).toContain('Simplified Chinese');
    expect(prompt).toContain('Return a single valid JSON object');
  });

  it('asks the translator for alternatives, notes and chunks', () => {
    const prompt = buildTranslateSystem({ sourceName: 'English', targetName: 'Chinese', uiLocale: 'en' });
    expect(prompt).toContain('"alternatives"');
    expect(prompt).toContain('"chunks"');
    expect(prompt).toContain('English');
  });
});

describe('dictionary helpers', () => {
  it('normalises punctuation and curly apostrophes', () => {
    expect(normalizeToken('“Tomato,”', 'en')).toBe('tomato');
    expect(normalizeToken("I’d", 'en')).toBe("i'd");
    expect(normalizeToken('番茄。', 'zh')).toBe('番茄');
  });

  it('decides what can be clicked', () => {
    expect(isLookupableToken('tomato')).toBe(true);
    expect(isLookupableToken('a')).toBe(false);
    expect(isLookupableToken('。')).toBe(false);
    expect(isLookupableToken('早茶')).toBe(true);
  });

  it('tokenises a line for clickable words', () => {
    const tokens = tokenizeLine('This is my kitchen window.', 'en');
    expect(tokens.map((token) => token.text).join('')).toBe('This is my kitchen window.');
    expect(tokens.some((token) => token.lookupable && token.text === 'kitchen')).toBe(true);
  });

  it('finds local senses and simple inflections', () => {
    const base = getLocalLookup('serendipity', 'en');
    expect(Array.isArray(base.local)).toBe(true);
    const plural = getLocalLookup('windows', 'en');
    expect(Array.isArray(plural.local)).toBe(true);
  });
});
