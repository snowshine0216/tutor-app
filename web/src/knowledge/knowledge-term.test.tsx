import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_TERM, KNOWLEDGE_TERMS } from '@tutor/shared';
import type { Topic } from '../api';
import { blank, EntryForm } from './EntryForm';
import { TopicRow } from './TopicRow';
import { Knowledge } from '../pages/Knowledge';

const sampleTopic = (overrides: Partial<Topic> = {}): Topic => ({
  id: 1,
  subject: 'math',
  topic: '凑十法',
  note: '先凑成十',
  pitfalls: '',
  state: 'review',
  learnedOn: '2026-12-30',
  term: '二年级 下半学期',
  updated: 1,
  stats: { total: 0, wrong: 0, recent: [] },
  ...overrides,
});

describe('T173 knowledge term UI', () => {
  it('defaults blank() to 一年级 上半学期 and renders all 18 options in EntryForm', () => {
    const fresh = blank('english');
    expect(fresh.term).toBe(DEFAULT_KNOWLEDGE_TERM);
    expect(fresh.subject).toBe('english');

    const html = renderToStaticMarkup(
      <EntryForm draft={fresh} set={vi.fn()} save={vi.fn()} cancel={vi.fn()} busy={false} />,
    );
    expect(html).toContain('年级学期');
    for (const term of KNOWLEDGE_TERMS) {
      expect(html).toContain(`value="${term}"`);
    }
    expect(html).toContain(`value="${DEFAULT_KNOWLEDGE_TERM}" selected=""`);

    const editHtml = renderToStaticMarkup(
      <EntryForm draft={{ ...fresh, id: 7, term: '三年级' }} set={vi.fn()} save={vi.fn()} cancel={vi.fn()} busy={false} />,
    );
    expect(editHtml).toContain('value="三年级" selected=""');
  });

  it('displays term on TopicRow and keeps 已学会 button for non-learned rows', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TopicRow entry={sampleTopic()} selected={false} disabled={false} busy={false}
          toggle={vi.fn()} edit={vi.fn()} learned={vi.fn()} />
      </MemoryRouter>,
    );
    expect(html).toContain('数学 · 二年级 下半学期 · 2026-12-30');
    expect(html).toContain('已学会');
  });

  it('renders 筛选年级学期 filter in Knowledge with URL term selected and 清除筛选 button', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/parent/knowledge?term=' + encodeURIComponent('一年级')]}>
        <Knowledge />
      </MemoryRouter>,
    );
    expect(html).toContain('筛选年级学期');
    for (const term of KNOWLEDGE_TERMS) {
      expect(html).toContain(`value="${term}"`);
    }
    expect(html).toContain('value="一年级" selected=""');
    expect(html).toContain('清除筛选');
  });
});
