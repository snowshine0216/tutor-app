import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { TutorProvider } from '../tutor';
import type { Lesson } from '@tutor/shared';
import { ReadAlong } from './ReadAlong';
import { questionOf, readSteps } from './steps';
import { NotesResult } from '../check/NotesResult';

const points = [
  { text: 'Key Points 1: Hello\nSay hello to greet someone.', explain: '用来打招呼的句子。' },
  { text: 'Key Points 2: Colours\nRed, blue, and yellow.', explain: '常见的颜色单词。' },
];

const notesLesson: Lesson = { id: 'notes-1', subject: 'english', points, questions: [] };
const mathNotesLesson: Lesson = { id: 'notes-math', subject: 'math', points: [{ text: '凑十法', explain: '先把小数拆开凑成十。' }], questions: [] };

describe('notes-only web pages', () => {
  it('renders ReadAlong notes-only view with 读原文 / 听讲解, forward button, friendly end line, and no question UI', { meta: { guards: ['R358.8'] } }, () => {
    const html = renderToStaticMarkup(<MemoryRouter><TutorProvider><ReadAlong lesson={notesLesson} /></TutorProvider></MemoryRouter>);
    expect(html).toContain('先学知识点');
    expect(html).toContain('1 / 2');
    expect(html).toContain('Key Points 1: Hello');
    expect(html).toContain('用来打招呼的句子。');
    expect(html).toContain('读原文');
    expect(html).toContain('听讲解');
    expect(html).toContain('下一个知识点');
    expect(html).toContain('这一页只有知识点');
    expect(html).not.toContain('question-card');
    expect(html).not.toContain('follow-up');
    expect(html).not.toContain('study-later');
    expect(html).not.toContain('下一题');
    expect(html).not.toContain('0 / 0');
  });

  it('keeps points for a notes-only math page and handles questionOf safely', { meta: { guards: ['R358.14'] } }, () => {
    const steps = readSteps(mathNotesLesson);
    expect(steps).toEqual([{ kind: 'point', text: '凑十法', explain: '先把小数拆开凑成十。' }]);
    expect(questionOf(steps, 0)).toBe(-1);
  });

  it('NotesResult shows notes and a clear nothing-to-check message without 0/0', { meta: { guards: ['R358.9'] } }, () => {
    const checkHtml = renderToStaticMarkup(
      <NotesResult points={points} subject="english" lang="zh" onReset={() => undefined} />,
    );
    expect(checkHtml).toContain('Key Points 1: Hello');
    expect(checkHtml).toContain('没有需要批改的题目');
    expect(checkHtml).not.toContain('0 / 0');
  });

  it('tells her a question was cut off instead of saying the page has none', { meta: { guards: ['R358.22'] } }, () => {
    const result = (lang: 'zh' | 'en') => renderToStaticMarkup(
      <NotesResult points={points} subject="english" lang={lang} cut onReset={() => undefined} />,
    );
    expect(result('zh')).toContain('没拍全');
    expect(result('zh')).not.toContain('没有需要批改的题目');
    expect(result('en')).not.toContain('nothing to check');
  });

  it('ends a notes page with an unread question by asking for a closer photo', { meta: { guards: ['R358.26'] } }, () => {
    const html = renderToStaticMarkup(<MemoryRouter><TutorProvider><ReadAlong lesson={{ ...notesLesson, skipped: ['19'] }} /></TutorProvider></MemoryRouter>);
    expect(html).toContain('没读清楚');
    expect(html).not.toContain('没有题目');
  });
});
