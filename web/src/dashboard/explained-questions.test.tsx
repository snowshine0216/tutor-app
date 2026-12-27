import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { AttemptRow } from '../api';
import { History } from './History';
import { ExplainedList, explanationPractice } from './ExplainedQuestions';
import { getExplained } from './explained-api';

const row: AttemptRow = {
  id: '1', ts: 1, day: '2026-12-26', source: 'homework', subject: 'english',
  skill: 'reading', question: 'Can you see the dog?', student: '', correct: 'Yes', right: false, err: 'wrong',
  failCount: 3, explainedCount: 2,
};
const question = { id: 7, question: row.question, subject: row.subject, day: row.day, count: 2 };
const show = (body: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{body}</MemoryRouter>);
const noop = () => undefined;

it('shows the explanation tag beside the existing mistake count', { meta: { guards: ['R363.13'] } }, () => {
  const html = show(<History rows={[row]} refresh={noop} />);
  expect(html).toMatch(/错 3 次<\/span><span[^>]*>听过讲解 2 次<\/span>/);
  expect(show(<History rows={[{ ...row, explainedCount: undefined }]} refresh={noop} />)).not.toContain('听过讲解');
});

it('shows empty and paged explanation rows with independent practice and deletion actions', { meta: { guards: ['R363.14'] } }, () => {
  const html = show(<ExplainedList data={{ rows: [question], total: 21, page: 2, size: 20 }} busy={false} onPage={noop} onRemove={noop} />);
  for (const text of [row.question, '英语', row.day, '听过讲解 2 次', '生成练习单', '删除', '第 2 / 2 页']) {
    expect(html).toContain(text);
  }
  expect(explanationPractice(question)).toMatchObject({ subject: 'english', skill: row.question, focus: row.question });
  expect(show(<ExplainedList data={{ rows: [], total: 0, page: 1, size: 20 }} busy={false} onPage={noop} onRemove={noop} />))
    .toContain('还没有听过讲解的题。');
});

afterEach(() => { vi.unstubAllGlobals(); });

it('sends the page number and filters in getExplained', { meta: { guards: ['R363.26'] } }, async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ rows: [], total: 0, page: 3, size: 20 })));
  vi.stubGlobal('fetch', fetch);
  await getExplained({ subject: 'math', from: '2026-12-01', to: '2026-12-20' }, 3);
  const url = String(fetch.mock.calls[0]?.[0] ?? '');
  const [path, query = ''] = url.split('?');
  expect(path).toBe('/api/explained');
  expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
    subject: 'math', from: '2026-12-01', to: '2026-12-20', page: '3',
  });
});
