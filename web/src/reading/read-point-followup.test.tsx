import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { Lesson, LessonQuestion } from '@tutor/shared';

vi.mock('../tutor', () => ({
  useTutor: () => ({
    lang: 'zh', tutorName: '喵老师', childName: '', grade: 'G1', bubble: '', mood: 'idle',
    speech: { key: '', state: 'idle' }, followup: true,
    say: vi.fn(), stopSpeech: vi.fn(), think: vi.fn(), talk: vi.fn(),
    clearBubble: vi.fn(), applySettings: vi.fn(),
  }),
  useFollowupOn: () => true,
}));

import { ReadAlong } from './ReadAlong';

const q = (n: number, sentence: string): LessonQuestion => ({
  n, label: String(n), sentence, meaning: '', prompt: '', keywords: [], options: [],
});

const baseQuestions = [q(1, 'First question?'), q(2, 'Second question?')];
const withPoint: Lesson = {
  id: 'pt-fu', subject: 'english',
  points: [{ text: 'Key Point', explain: '说明' }],
  questions: baseQuestions,
};
const withoutPoint: Lesson = { id: 'no-pt-fu', subject: 'english', questions: baseQuestions };

const render = (lesson: Lesson) => renderToStaticMarkup(<MemoryRouter><ReadAlong lesson={lesson} /></MemoryRouter>);

const followUpSlotHidden = (html: string) => {
  const match = html.match(/<div class="read-followup-slot"[^>]*>/);
  if (match) return match[0].includes('display:none');
  const pane = html.match(/<div class="read-question-pane"[^>]*>/);
  return Boolean(pane?.[0].includes('display:none'));
};

const wrapperHidden = (html: string, className: string) => {
  const match = html.match(new RegExp(`<div class="${className}"[^>]*>`));
  return Boolean(match?.[0].includes('display:none'));
};

describe('读题追问 visibility with the question list', () => {
  it('shows only 读题追问 under the list while a 知识点 is shown, keeping card, 记为待复习题 and video hidden', { meta: { guards: ['R406.17'] } }, () => {
    const html = render(withPoint);
    expect(html).toContain('Key Point');
    expect(html).toContain('题目列表');
    expect(html.indexOf('题目列表')).toBeLessThan(html.indexOf('读题追问'));
    expect(followUpSlotHidden(html)).toBe(false);
    expect(wrapperHidden(html, 'read-question-main')).toBe(true);
    expect(wrapperHidden(html, 'read-question-extras')).toBe(true);
    expect(html.indexOf('class="read-question-main"')).toBeLessThan(html.indexOf('class="question-card"'));
    expect(html.indexOf('class="read-question-extras"')).toBeLessThan(html.indexOf('class="study-later"'));
    expect(html).toContain('class="read-question-pane"');
  });

  it('keeps 读题追问 hidden on a list without a 知识点', { meta: { guards: ['R406.18'] } }, () => {
    const html = render(withoutPoint);
    expect(html).toContain('题目列表');
    expect(html).toContain('读题追问');
    expect(followUpSlotHidden(html)).toBe(true);
  });
});
