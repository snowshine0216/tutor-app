import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { QuestionCard, StepPanel, StudyLater } from './ReadParts';
import { readSteps } from './steps';

vi.mock('../tutor', () => ({ useTutor: () => ({ speech: { state: 'idle' }, say: vi.fn() }) }));

const q: LessonQuestion = {
  n: 1, sentence: 'There are 13 birds. 5 fly away. How many are left?',
  meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', prompt: '你能试试吗？', keywords: [], options: [],
};
const lesson: Lesson = { id: 'photo', subject: 'math', questions: [q] };
const render = (node: ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

it('shows 读题目和选项 and 帮我读懂, and never the Chinese meaning on open', { meta: { guards: ['R401.27'] } }, () => {
  const card = render(<QuestionCard q={q} at={1} of={1} subject="math" />);
  expect(card).toContain('读题目和选项');
  expect(card).not.toContain('听中文题意');
  expect(card).not.toContain(q.meaning);
  const panel = render(<StepPanel step={{ kind: 'question', q: 0 }} index={0} points={0} current={q} subject="math"
    busy={false} forward={null} next={-1} onBack={() => undefined} onGo={() => undefined} onExplain={() => undefined} onUnderstand={() => undefined} />);
  expect(panel).toContain('帮我读懂');
  expect(panel).not.toContain('看整句意思');
  expect(panel).not.toContain('听讲解');
  expect(readSteps(lesson)).toEqual([{ kind: 'question', q: 0 }]);
});

it('lets 记为待复习题 work when the page has no meaning', { meta: { guards: ['R401.28'] } }, () => {
  const bare = { ...q, meaning: '' };
  const html = render(<StudyLater lesson={lesson} current={bare} figureWait="" onMistake={() => undefined} />);
  expect(html).toContain('记为待复习题');
});
