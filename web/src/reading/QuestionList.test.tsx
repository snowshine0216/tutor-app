import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { TutorProvider } from '../tutor';
import { QuestionList } from './QuestionList';
import { NotesOnly } from './NotesOnly';
import { ReadAlong } from './ReadAlong';

const q = (n: number, more: Partial<LessonQuestion> = {}): LessonQuestion => ({
  n,
  sentence: `Question ${n}?`,
  meaning: `HIDDEN_MEANING_${n}`,
  prompt: 'HIDDEN_PROMPT',
  keywords: [],
  options: [],
  ...more,
});

const lesson: Lesson = {
  id: 'ql-1',
  subject: 'english',
  questions: [
    q(1, { label: '1', sentence: 'Draw a line.' }),
    q(2, { label: '2(1)', sentence: 'Look at the box. Count the red balls?' }),
    q(3, { label: '2(2)', sentence: 'Look at the box. Count the blue balls?' }),
  ],
  skipped: ['3'],
};

describe('QuestionList component', () => {
  it('renders heading with total count, button rows, trimmed parts, seen badge, and no meanings', { meta: { guards: ['R406.9'] } }, () => {
    const html = renderToStaticMarkup(
      <QuestionList lesson={lesson} seen={[2]} busy={false} onOpen={() => undefined} onRetake={() => undefined} />,
    );
    expect(html).toContain('题目列表');
    expect(html).toContain('共 4 题');
    expect(html).toContain('<button type="button" class="q-row"');
    expect(html).toContain('第 1 题');
    expect(html).toContain('第 2(1) 题');
    expect(html).toContain('…red balls?');
    expect(html).toContain('…blue balls?');
    expect(html).toContain('看过');
    expect(html.match(/看过/g)).toHaveLength(1);
    expect(html).not.toContain('HIDDEN_MEANING');
    expect(html).not.toContain('HIDDEN_PROMPT');
  });

  it('renders skipped rows with 再拍这一题 and disables all rows while busy', { meta: { guards: ['R406.10'] } }, () => {
    const html = renderToStaticMarkup(
      <QuestionList lesson={lesson} seen={[]} busy={true} onOpen={() => undefined} onRetake={() => undefined} />,
    );
    expect(html).toContain('第 3 题 · 没读清楚');
    expect(html).toContain('再拍这一题');
    expect(html).toContain('从相册选');
    expect(html).toContain('capture="environment"');
    expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(5);
  });

  it('renders skipped list under 知识点 on a NotesOnly page with no readable questions', { meta: { guards: ['R406.11'] } }, () => {
    const notesSkipped: Lesson = {
      id: 'notes-skip',
      subject: 'english',
      points: [{ text: 'Key Box', explain: '说明' }],
      questions: [],
      skipped: ['4', '2'],
    };
    const html = renderToStaticMarkup(<TutorProvider><NotesOnly lesson={notesSkipped} onRetake={() => undefined} /></TutorProvider>);
    expect(html).toContain('Key Box');
    expect(html).toContain('题目列表');
    expect(html).toContain('共 2 题');
    expect(html.indexOf('第 2 题 · 没读清楚')).toBeLessThan(html.indexOf('第 4 题 · 没读清楚'));
    expect(html).toContain('再拍这一题');
  });

  it('keeps the question pane mounted with display:none while showing the list, and omits list for one readable question', { meta: { guards: ['R406.16'] } }, () => {
    const withPoint: Lesson = { ...lesson, points: [{ text: 'First Point', explain: '说明' }] };
    const multiHtml = renderToStaticMarkup(<MemoryRouter><TutorProvider><ReadAlong lesson={withPoint} /></TutorProvider></MemoryRouter>);
    expect(multiHtml).toContain('First Point');
    expect(multiHtml).toContain('题目列表');
    expect(multiHtml).toContain('style="display:none"');
    expect(multiHtml).toContain('class="read-question-pane"');
    expect(multiHtml).toContain('回到题目列表');

    const oneHtml = renderToStaticMarkup(<MemoryRouter><TutorProvider><ReadAlong lesson={{ id: 'one', subject: 'english', questions: [q(1)] }} /></TutorProvider></MemoryRouter>);
    expect(oneHtml).not.toContain('题目列表');
    expect(oneHtml).not.toContain('回到题目列表');
    expect(oneHtml).not.toContain('display:none');
  });
});
