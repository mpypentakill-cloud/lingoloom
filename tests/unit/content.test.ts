import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import library from '../../src/data/library.json';
import lexicon from '../../src/data/lexicon.json';
import phrasebook from '../../src/data/phrasebook.json';
import scenarios from '../../src/data/scenarios.json';
import type { Lesson, PhraseEntry, Scenario } from '../../src/types';

const root = resolve(__dirname, '../..');
const lessons = library as Lesson[];
const phrases = phrasebook as PhraseEntry[];
const scenes = scenarios as Scenario[];

describe('starter content', () => {
  it('ships the promised counts and all six lesson formats', () => {
    expect(lessons).toHaveLength(18);
    expect(lessons.filter((lesson) => lesson.language === 'en')).toHaveLength(12);
    expect(lessons.filter((lesson) => lesson.language === 'es')).toHaveLength(3);
    expect(lessons.filter((lesson) => lesson.language === 'zh')).toHaveLength(3);
    for (const type of ['video', 'podcast', 'story', 'dialogue', 'news', 'film']) {
      expect(lessons.filter((lesson) => lesson.type === type).length).toBeGreaterThanOrEqual(2);
    }
    expect(lexicon.length).toBeGreaterThanOrEqual(40);
    expect(phrases.length).toBeGreaterThanOrEqual(24);
    expect(scenes).toHaveLength(10);
  });

  it('has unique ids and bilingual copy on every lesson', () => {
    expect(new Set(lessons.map((lesson) => lesson.id)).size).toBe(lessons.length);
    expect(new Set(scenes.map((scenario) => scenario.id)).size).toBe(scenes.length);
    for (const lesson of lessons) {
      expect(lesson.segments.length).toBeGreaterThanOrEqual(5);
      expect(lesson.keyPhrases.length).toBeGreaterThanOrEqual(2);
      for (const segment of lesson.segments) {
        expect(segment.text.trim().length).toBeGreaterThan(0);
        expect(segment.translations.zh.trim().length).toBeGreaterThan(0);
        expect(segment.translations.en.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('ships every segment audio clip and every starter pack', () => {
    let clips = 0;
    for (const lesson of lessons) {
      lesson.segments.forEach((_, index) => {
        const path = resolve(root, 'public/audio', lesson.id, `${index}.mp3`);
        expect(existsSync(path), `missing audio: ${lesson.id}/${index}`).toBe(true);
        expect(statSync(path).size).toBeGreaterThan(1000);
        clips += 1;
      });
    }
    expect(clips).toBe(120);
    for (const pack of ['en-starter', 'es-starter', 'zh-starter']) {
      const path = resolve(root, 'public/packs', `${pack}.lingopack`);
      expect(existsSync(path), `missing pack: ${pack}`).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(100_000);
    }
    expect(existsSync(resolve(root, 'public/packs/index.json'))).toBe(true);
  });

  it('gives every scenario complete demo turns and task coverage', () => {
    for (const scenario of scenes) {
      expect(scenario.demo.length).toBeGreaterThanOrEqual(4);
      expect(scenario.tasks.length).toBeGreaterThanOrEqual(3);
      const covered = new Set(scenario.demo.map((turn) => turn.taskId).filter(Boolean));
      for (const task of scenario.tasks) expect(covered.has(task.id)).toBe(true);
      for (const turn of scenario.demo) {
        expect(turn.user.length).toBeGreaterThan(0);
        expect(turn.reply.length).toBeGreaterThan(0);
        expect(turn.replyTranslation.zh.length).toBeGreaterThan(0);
        expect(turn.replyTranslation.en.length).toBeGreaterThan(0);
        for (const correction of turn.corrections ?? []) {
          expect(turn.user.toLowerCase()).toContain(correction.wrong.toLowerCase());
        }
      }
    }
  });

  it('keeps the phrasebook and packs index in sync', () => {
    const index = JSON.parse(readFileSync(resolve(root, 'public/packs/index.json'), 'utf8')) as Array<{ id: string; lessonIds: string[] }>;
    expect(index.map((pack) => pack.id)).toEqual(['en-starter', 'es-starter', 'zh-starter']);
    const english = index.find((pack) => pack.id === 'en-starter');
    expect(english?.lessonIds).toHaveLength(12);
  });
});
