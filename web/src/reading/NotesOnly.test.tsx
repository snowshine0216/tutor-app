import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { TutorProvider } from '../tutor';
import type { Lesson } from '@tutor/shared';
import { ReadAlong } from './ReadAlong';
import { questionOf, readSteps } from './steps';
import { SheetView } from '../talk/ToolPanels';
import { NotesResult } from '../check/NotesResult';
import { NO_TOOLS, toolsReduce } from '../talk/tools';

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

  it('SheetView and NotesResult show notes and a clear nothing-to-check message without 0/0', { meta: { guards: ['R358.9'] } }, () => {
    const talkHtml = renderToStaticMarkup(
      <SheetView sheet={{ subject: 'english', title: 'Key Points', items: [], points, pending: [] }} />,
    );
    expect(talkHtml).toContain('Key Points 1: Hello');
    expect(talkHtml).toContain('这一页只有知识点');
    expect(talkHtml).not.toContain('talk-list');

    const checkHtml = renderToStaticMarkup(
      <NotesResult points={points} subject="english" lang="zh" onReset={() => undefined} />,
    );
    expect(checkHtml).toContain('Key Points 1: Hello');
    expect(checkHtml).toContain('没有需要批改的题目');
    expect(checkHtml).not.toContain('0 / 0');
  });

  it('tells her a question was cut off instead of saying the page has none', { meta: { guards: ['R358.22'] } }, () => {
    const skipped = ['第3题右边没拍全'];
    const talkHtml = renderToStaticMarkup(
      <SheetView sheet={{ subject: 'english', title: 'Key Points', items: [], points, skipped, pending: [] }} />,
    );
    expect(talkHtml).toContain('第3题右边没拍全');
    expect(talkHtml).not.toContain('没有题目');
    const result = (lang: 'zh' | 'en') => renderToStaticMarkup(
      <NotesResult points={points} subject="english" lang={lang} cut onReset={() => undefined} />,
    );
    expect(result('zh')).toContain('没拍全');
    expect(result('zh')).not.toContain('没有需要批改的题目');
    expect(result('en')).not.toContain('nothing to check');
    const view = toolsReduce(NO_TOOLS, { type: 'show', view: 'sheet', subject: 'english', title: 't', items: [], points, skipped, pending: [] });
    expect(view.sheet?.skipped).toEqual(skipped);
  });

  it('ends a notes page with an unread question by asking for a closer photo', { meta: { guards: ['R358.26'] } }, () => {
    const html = renderToStaticMarkup(<MemoryRouter><TutorProvider><ReadAlong lesson={{ ...notesLesson, skipped: ['19'] }} /></TutorProvider></MemoryRouter>);
    expect(html).toContain('没读清楚');
    expect(html).not.toContain('没有题目');
  });
});
