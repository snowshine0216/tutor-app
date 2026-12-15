import { describe, it, expect } from 'vitest';
import type { Lesson } from '@tutor/shared';
import { readSteps } from './steps';

const lesson: Lesson = { id: 'l', subject: 'english', questions: [{ n: 1, sentence: 'Where are you from?', meaning: '问你从哪里来', prompt: '你会怎么回答？',
  keywords: [{ word: 'from', meaning: '来自' }], options: [] }] };

describe('readSteps (拍照读题 order)', () => {
  it('F4 (R61): the knowledge boxes come first, then the key words, then the whole sentence', () => {
    const points = [{ text: '知识点总结 Where are you from? → I am from + 国家', explain: '用 I am from 回答' }];
    expect(readSteps({ ...lesson, points }).map((s) => s.kind)).toEqual(['point', 'word', 'meaning']);
    expect(readSteps({ ...lesson, points })[0]).toMatchObject({ kind: 'point', text: points[0].text, explain: points[0].explain });
  });
  it('a page without boxes starts with the key words', () => {
    expect(readSteps(lesson).map((s) => s.kind)).toEqual(['word', 'meaning']);
  });
});
