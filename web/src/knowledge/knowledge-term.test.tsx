import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KNOWLEDGE_GRADE,
  DEFAULT_KNOWLEDGE_SEMESTER,
  KNOWLEDGE_GRADES,
  KNOWLEDGE_SEMESTERS,
} from '@tutor/shared';
import type { Topic } from '../api';
import { blank, EntryForm } from './EntryForm';
import { TopicRow } from './TopicRow';
import { Knowledge, payloadForSave } from '../pages/Knowledge';

const sampleTopic = (overrides: Partial<Topic> = {}): Topic => ({
  id: 1,
  subject: 'math',
  topic: '凑十法',
  note: '先凑成十',
  pitfalls: '',
  state: 'review',
  learnedOn: '2026-12-30',
  grade: '二年级',
  semester: '下半学期',
  term: '二年级 下半学期',
  updated: 1,
  stats: { total: 0, wrong: 0, recent: [] },
  ...overrides,
});

describe('T179 knowledge grade & semester UI', () => {
  it('defaults blank() to 一年级 + 上半学期 and renders separate 年级 and 学期 selects in EntryForm', () => {
    const fresh = blank('english');
    expect([fresh.grade, fresh.semester, fresh.subject]).toEqual([DEFAULT_KNOWLEDGE_GRADE, DEFAULT_KNOWLEDGE_SEMESTER, 'english']);
    expect(fresh).not.toHaveProperty('term');
    const html = renderToStaticMarkup(<EntryForm draft={fresh} set={vi.fn()} save={vi.fn()} cancel={vi.fn()} busy={false} />);
    expect(html).toContain('年级');
    expect(html).toContain('学期');
    expect(html).not.toContain('年级学期');
    for (const grade of KNOWLEDGE_GRADES) expect(html).toContain(`value="${grade}"`);
    expect(html).toContain('<option value="">全部</option>');
    for (const semester of KNOWLEDGE_SEMESTERS) expect(html).toContain(`value="${semester}"`);
    expect(html).toContain(`value="${DEFAULT_KNOWLEDGE_GRADE}" selected=""`);
    expect(html).toContain(`value="${DEFAULT_KNOWLEDGE_SEMESTER}" selected=""`);
  });

  it('preselects edited grade and whole-grade 全部 semester in EntryForm', () => {
    const edited = { ...blank('math'), id: 7, grade: '三年级' as const, semester: '' as const };
    const html = renderToStaticMarkup(<EntryForm draft={edited} set={vi.fn()} save={vi.fn()} cancel={vi.fn()} busy={false} />);
    expect(html).toContain('value="三年级" selected=""');
    expect(html).toContain('<option value="" selected="">全部</option>');
  });

  it('displays formatted grade/semester on TopicRow (with whole-grade omitting semester)', () => {
    const semHtml = renderToStaticMarkup(
      <MemoryRouter>
        <TopicRow entry={sampleTopic()} selected={false} disabled={false} busy={false}
          toggle={vi.fn()} edit={vi.fn()} learned={vi.fn()} />
      </MemoryRouter>,
    );
    expect(semHtml).toContain('数学 · 二年级 下半学期 · 2026-12-30');
    expect(semHtml).toContain('已学会');

    const wholeHtml = renderToStaticMarkup(
      <MemoryRouter>
        <TopicRow entry={sampleTopic({ grade: '三年级', semester: '', term: '三年级' })} selected={false} disabled={false} busy={false}
          toggle={vi.fn()} edit={vi.fn()} learned={vi.fn()} />
      </MemoryRouter>,
    );
    expect(wholeHtml).toContain('数学 · 三年级 · 2026-12-30');
  });

  it('renders 筛选年级 and 筛选学期 filters in Knowledge with URL params selected and 清除筛选', () => {
    const qs = `grade=${encodeURIComponent('一年级')}&semester=${encodeURIComponent('下半学期')}`;
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/parent/knowledge?' + qs]}>
        <Knowledge />
      </MemoryRouter>,
    );
    expect(html).toContain('筛选年级');
    expect(html).toContain('筛选学期');
    expect(html).not.toContain('筛选年级学期');
    for (const grade of KNOWLEDGE_GRADES) expect(html).toContain(`value="${grade}"`);
    for (const semester of KNOWLEDGE_SEMESTERS) expect(html).toContain(`value="${semester}"`);
    expect(html).toContain('value="一年级" selected=""');
    expect(html).toContain('value="下半学期" selected=""');
    expect(html).toContain('清除筛选');
  });

  it('omits untouched grade and semester independently on edit and strips legacy term', () => {
    const initial = { grade: '一年级' as const, semester: '下半学期' as const };
    const edited = { ...blank('english'), id: 7, topic: 'cat', grade: '一年级' as const, semester: '下半学期' as const, term: '一年级 下半学期' as const };
    expect(payloadForSave(edited, initial)).not.toHaveProperty('grade');
    expect(payloadForSave(edited, initial)).not.toHaveProperty('semester');
    expect(payloadForSave(edited, initial)).not.toHaveProperty('term');
    const gradeOnly = payloadForSave({ ...edited, grade: '三年级' }, initial);
    expect(gradeOnly.grade).toBe('三年级');
    expect(gradeOnly).not.toHaveProperty('semester');
    expect(gradeOnly).not.toHaveProperty('term');
    const semOnly = payloadForSave({ ...edited, semester: '' }, initial);
    expect(semOnly.semester).toBe('');
    expect(semOnly).not.toHaveProperty('grade');
    expect(semOnly).not.toHaveProperty('term');
    const fresh = payloadForSave(blank('math'), undefined);
    expect([fresh.grade, fresh.semester]).toEqual([DEFAULT_KNOWLEDGE_GRADE, DEFAULT_KNOWLEDGE_SEMESTER]);
    expect(fresh).not.toHaveProperty('term');
  });
});
