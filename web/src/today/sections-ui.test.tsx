import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { groupTasksForDay } from '@tutor/shared';
import type { Task, TaskSection } from './api';
import { day, task } from './fixtures.test-helper';
import { SectionGroup } from './SectionGroup';
import { SectionManager, validateSectionNameClient } from './SectionManager';
import { isSectionCollapsed, nextCollapseMap, taskSectionKey } from './useSectionCollapse';
import { MainFields } from './ParentFields';
import { formFor } from './form';
import { CalendarCard } from '../calendar/CalendarCard';

const noop = () => undefined;
const sec1: TaskSection = { id: 's1', name: '晨读', sort: 1 };
const sec2: TaskSection = { id: 's2', name: '空分区', sort: 2 };
const mkTask = (id: string, title: string, over: Partial<Task> = {}): Task => ({
  ...task, id, title, sectionId: null, manualOrder: null, done: false, ...over,
});

describe('section collapse state helpers', () => {
  it('defaults active sections expanded, done collapsed, and resets on day change', () => {
    const dayMap = nextCollapseMap({ day, map: { done: false, s1: true } }, day);
    expect(isSectionCollapsed(dayMap.map, 'done')).toBe(false);
    expect(isSectionCollapsed(dayMap.map, 's1')).toBe(true);
    const nextDay = nextCollapseMap(dayMap, '2026-12-29');
    expect(isSectionCollapsed(nextDay.map, 'done')).toBe(true);
    expect(isSectionCollapsed(nextDay.map, 'default')).toBe(false);
    expect(isSectionCollapsed(nextDay.map, 's1')).toBe(false);
  });

  it('computes section key for uncheck restoration and GoTo expansion', () => {
    expect(taskSectionKey({ done: true, sectionId: 's1' })).toBe('done');
    expect(taskSectionKey({ done: false, sectionId: 's1' })).toBe('s1');
    expect(taskSectionKey({ done: false, sectionId: null })).toBe('default');
  });
});

describe('SectionGroup and SectionManager markup', () => {
  it('renders header toggle, count, drop target attribute, and empty message for active sections', () => {
    const html = renderToStaticMarkup(
      <SectionGroup kind="custom" section={sec2} title="空分区" count={0} collapsed={false} onToggle={noop} emptyLabel="这个分区这天没有任务。" />,
    );
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('data-section-drop="s2"');
    expect(html).toContain('(0)');
    expect(html).toContain('这个分区这天没有任务。');
  });

  it('omits body when collapsed and omits drop target on done section', () => {
    const html = renderToStaticMarkup(
      <SectionGroup kind="done" title="已完成" count={2} collapsed onToggle={noop}>
        <p>隐藏内容</p>
      </SectionGroup>,
    );
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('已完成');
    expect(html).toContain('(2)');
    expect(html).not.toContain('data-section-drop');
    expect(html).not.toContain('隐藏内容');
  });

  it('validates custom section names client-side and renders add button in SectionManager', () => {
    expect(validateSectionNameClient('  ')).toBe('请填分区名称。');
    expect(validateSectionNameClient('a'.repeat(31))).toBe('分区名称最多 30 个字。');
    expect(validateSectionNameClient('待完成')).toBe('不能叫「待完成」或「已完成」。');
    expect(validateSectionNameClient(' 已完成 ')).toBe('不能叫「待完成」或「已完成」。');
    expect(validateSectionNameClient('晨读')).toBeUndefined();
    const html = renderToStaticMarkup(<SectionManager onCreate={async () => ({ ok: true })} />);
    expect(html).toContain('＋ 添加分区');
  });

  it('renders 分区 select in ParentFields', () => {
    const formHtml = renderToStaticMarkup(
      <MainFields day={day} draft={formFor(day, undefined, 's1')} errors={{}} update={noop} focus={null} sections={[sec1, sec2]} />,
    );
    expect(formHtml).toContain('分区');
    expect(formHtml).toContain('待完成（默认）');
    expect(formHtml).toContain('晨读');
  });

  it('orders WeekCell tasks via groupTasksForDay', () => {
    const tasks = [mkTask('d1', '已做', { done: true }), mkTask('a1', '口算10'), mkTask('a2', '口算2'), mkTask('c1', '朗读', { sectionId: 's1' })];
    const grouped = groupTasksForDay(tasks.map((t) => ({ ...t, sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null })), [sec1]);
    expect([...grouped.todo.tasks, ...grouped.custom.flatMap((c) => c.tasks), ...grouped.done.tasks].map((t) => t.id))
      .toEqual(['a2', 'a1', 'c1', 'd1']);
    const calHtml = renderToStaticMarkup(<CalendarCard day={day} today={day} zoom="week" sections={[sec1]}
      info={(d) => ({ day: d, tasks: d === day ? tasks : [], hasDiary: false, diaryText: '' })}
      loadStatus="ready" weekStatus={() => 'ready'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />);
    expect(calHtml.indexOf('口算2')).toBeLessThan(calHtml.indexOf('口算10'));
    expect(calHtml.indexOf('口算10')).toBeLessThan(calHtml.indexOf('已做'));
  });
});
