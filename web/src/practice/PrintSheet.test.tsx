import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PracticeItem } from '@tutor/shared';
import { PrintSheetContent } from './PrintSheet';
import { Question } from './Question';
import { buildSheet } from './sheet';
import { start } from './view';

const item = (p: Partial<PracticeItem> = {}): PracticeItem => ({
  level: 1,
  topic: 'Food – orange, bread',
  q_zh: '看图选词',
  q_en: 'Fill in the blank: I like ___ for breakfast.',
  answer: 'bread',
  choices: [],
  hint_zh: '想想面包',
  hint_en: 'Think of a bakery food.',
  ...p,
});

describe('R94: PrintSheet and Question strip subtitles and keep English worksheets Chinese-free', () => {
  it('R94: English PrintSheetContent contains zero Chinese characters and zero topic subtitles', { meta: { guards: ['R94.7'] } }, () => {
    const sheet = buildSheet(
      {
        subject: 'english',
        skill: '知识库综合练习',
        items: [
          item({ level: 1, topic: 'Food – salad, dumplings', q_en: 'Write the missing letter: d __ mplings', answer: 'u', choices: [] }),
          item({ level: 5, topic: 'My toys – car, robot', q_en: 'A: What is this?\nB: It is a ___.', answer: 'car', choices: ['car', 'doll', 'plane'] }),
        ],
        tip: { zh: 'Read each sentence carefully.', examples: ['This is a car.'], mistake: 'Avoid mixing up this and these.' },
      },
      { childName: 'Lily', date: new Date(2026, 11, 17), lang: 'zh' },
    );
    const html = renderToStaticMarkup(<PrintSheetContent sheet={sheet} />);
    expect(html).not.toMatch(/[\u4e00-\u9fff]/);
    expect(html).not.toContain('Food – salad, dumplings');
    expect(html).not.toContain('My toys – car, robot');
    expect(html).toContain('Meow Tutor Worksheet');
    expect(html).toContain('Answer Key');
  });

  it('R94: math PrintSheetContent and Question omit per-question topic subtitles', () => {
    const mathItem = item({ topic: '20以内进位加法 · 凑十法', q_zh: '8 + 5 = □', q_en: '', answer: '13', check: { kind: 'arith', expr: '8+5' } });
    const sheet = buildSheet({ subject: 'math', skill: '20以内加法', items: [mathItem] }, { childName: '小雨', date: new Date(2026, 11, 17), lang: 'zh' });
    const printHtml = renderToStaticMarkup(<PrintSheetContent sheet={sheet} />);
    expect(printHtml).not.toContain('20以内进位加法 · 凑十法');

    const questionHtml = renderToStaticMarkup(
      <Question it={mathItem} st={start()} total={1} subject="math" lang="zh" feedback={null} onCheck={() => {}} onHint={() => {}} onNext={() => {}} />,
    );
    expect(questionHtml).not.toContain('知识点 ·');
    expect(questionHtml).not.toContain('20以内进位加法 · 凑十法');

    const enQuestionHtml = renderToStaticMarkup(
      <Question it={item()} st={start()} total={1} subject="english" lang="zh" feedback={null} onCheck={() => {}} onHint={() => {}} onNext={() => {}} />,
    );
    expect(enQuestionHtml).not.toContain('知识点 ·');
    expect(enQuestionHtml).not.toContain('Food – orange, bread');
    expect(enQuestionHtml).not.toContain('看图选词');
  });
});
