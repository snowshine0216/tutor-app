import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { groupTasksForDay } from '@tutor/shared';
import type { Task, TaskSection } from './api';
import { day, task } from './fixtures.test-helper';
import { SectionGroup } from './SectionGroup';
import { SectionManager, validateSectionNameClient } from './SectionManager';
import { isSectionCollapsed, nextCollapseMap, taskSectionKey, withDoneCleared, withExpandedOnDay } from './useSectionCollapse';
import { MainFields } from './ParentFields';
import { formFor } from './form';
import { begin, edit, entryFor, failed } from './saving';
import { unsavedItems } from './unsaved';
import { taskKey } from './writes';
import { CalendarCard } from '../calendar/CalendarCard';
import { unsavedHandlers } from '../pages/today-handlers';
import { isDragDisabled, keptFormFor } from '../pages/today-sections';
import { initialFormDraft } from './ParentForm';
import type { ParentTasks } from './useParentTasks';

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
    const tasks = [mkTask('d1', '已做', { done: true }), mkTask('z1', 'Zebra'), mkTask('a1', 'Alpha', { sectionId: 's1' })];
    const grouped = groupTasksForDay(tasks.map((t) => ({ ...t, sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null })), [sec1]);
    expect([...grouped.todo.tasks, ...grouped.custom.flatMap((c) => c.tasks), ...grouped.done.tasks].map((t) => t.id))
      .toEqual(['z1', 'a1', 'd1']);
    const calHtml = renderToStaticMarkup(<CalendarCard day={day} today={day} zoom="week" sections={[sec1]}
      info={(d) => ({ day: d, tasks: d === day ? tasks : [], hasDiary: false, diaryText: '' })}
      loadStatus="ready" weekStatus={() => 'ready'} onZoom={noop} onShift={noop} onSelectDay={noop} onRetry={noop} />);
    expect(calHtml.indexOf('Zebra')).toBeLessThan(calHtml.indexOf('Alpha'));
    expect(calHtml.indexOf('Alpha')).toBeLessThan(calHtml.indexOf('已做'));
  });

  it('keeps open editor mounted hidden when collapsed (B1) and surfaces failed saves in collapsed sections (B2)', () => {
    const html = renderToStaticMarkup(
      <SectionGroup kind="custom" section={sec1} title="晨读" count={1} collapsed onToggle={noop}
        keptOpen={<form aria-label="修改任务"><input defaultValue="草稿" /></form>}>
        <p>普通卡片</p>
      </SectionGroup>,
    );
    expect(html).toContain('hidden=""');
    expect(html).toContain('草稿');
    expect(html).not.toContain('普通卡片');
    const fail = failed(begin(edit(entryFor(day, mkTask('a', 'Alpha')), { done: true })), 503);
    const hidden = new Set(['a']);
    const shown = unsavedItems({ day, today: day, entries: { [taskKey(day, 'a')]: fail }, weeks: {}, epoch: 0, visible: true }, undefined, undefined, undefined, hidden);
    expect(shown.map((i) => i.kind)).toEqual(['failed']);
    const expanded = unsavedItems({ day, today: day, entries: { [taskKey(day, 'a')]: fail }, weeks: {}, epoch: 0, visible: true });
    expect(expanded).toEqual([]);
  });

  it('expands target day section for 去看看 (B3) and resets done collapse when done count hits zero (B6)', () => {
    const opened = withExpandedOnDay({ day: '2026-12-29', map: { s1: true } }, day, 'done');
    expect(opened.day).toBe(day);
    expect(isSectionCollapsed(opened.map, 'done')).toBe(false);
    const onNext = nextCollapseMap(opened, '2026-12-29');
    expect(isSectionCollapsed(nextCollapseMap(onNext, day).map, 'done')).toBe(true);
    const cleared = withDoneCleared(opened, day, true);
    expect(isSectionCollapsed(cleared.map, 'done')).toBe(true);
  });

  it('never renders an add-mode ParentForm in DoneSection and surfaces held photos in collapsed sections', () => {
    const fakeParent = { editor: { day, sectionId: null, openId: 1, clientId: 'c1' }, busy: false, enabled: true } as unknown as ParentTasks;
    expect(keptFormFor(fakeParent, day, undefined, [mkTask('d', '已做', { done: true })], [sec1])).toBeNull();
    expect(keptFormFor(fakeParent, day, null, [], [sec1])).not.toBeNull();
    const editParent = { ...fakeParent, editor: { day, task: mkTask('d', '已做', { done: true }), openId: 2, clientId: 'c2' } } as unknown as ParentTasks;
    expect(keptFormFor(editParent, day, undefined, [mkTask('d', '已做', { done: true })], [sec1])).not.toBeNull();
    const orphanAdd = { ...fakeParent, editor: { day, sectionId: 's1', openId: 3, clientId: 'c3' } } as unknown as ParentTasks;
    expect(keptFormFor(orphanAdd, day, null, [], [])).not.toBeNull();
    expect(keptFormFor(orphanAdd, day, undefined, [mkTask('d', '已做', { done: true })], [])).toBeNull();
    const snap = {
      day, today: day, entries: {}, weeks: { [day]: { load: 'ready' as const, data: { days: [{ day, tasks: [mkTask('d', '已做', { done: true })] }] } } },
      epoch: 0, visible: true, heldPhotos: { [`${day}/d`]: { title: '已做', photo: { base64: 'x', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,x' }, message: '没传上去' } },
    };
    expect(unsavedItems(snap, undefined, undefined, undefined, new Set(['d'])).map((i) => i.kind)).toEqual(['photo']);
    expect(unsavedItems(snap)).toEqual([]);
  });

  it('preserves modified ParentForm draft when its custom section is deleted and locks drag while editing', () => {
    const edited = { ...formFor(day, mkTask('b', 'Beta', { sectionId: 's1' })), title: 'Edited 原稿', sectionId: 's1' };
    const parent = { editor: { day, task: mkTask('b', 'Beta', { sectionId: 's1' }), openId: 7, clientId: 'c7' }, busy: false, enabled: true, currentDraftFor: (id: number) => (id === 7 ? edited : undefined) } as unknown as ParentTasks;
    const restored = initialFormDraft(day, parent.editor?.task, parent, []);
    expect(restored.title).toBe('Edited 原稿');
    expect(restored.sectionId).toBeNull();
    expect(isDragDisabled({ busy: false, editor: parent.editor })).toBe(true);
    expect(isDragDisabled({ busy: false, editor: undefined })).toBe(false);
  });

  it('expands collapsed section when viewEntry or openParent navigates to a notice', () => {
    const calls: [string, string][] = [];
    const doneTask = mkTask('d', '已做', { done: true });
    const view = {
      state: { day: '2026-12-29', today: day, entries: {}, weeks: {}, epoch: 0, visible: true },
      store: { snapshot: () => ({ day: '2026-12-29', today: day, entries: {}, weeks: { [day]: { load: 'ready', data: { days: [{ day, tasks: [doneTask] }] } } }, epoch: 0, visible: true }), select: noop },
    } as unknown as Parameters<typeof unsavedHandlers>[0];
    const diary = { store: { select: noop, retry: noop } } as unknown as Parameters<typeof unsavedHandlers>[1];
    const parent = { busy: false, dirty: false, leaveDay: noop, leaveForm: noop, openNotice: noop } as unknown as ParentTasks;
    const cal = { showDay: noop, onSelectDay: noop } as unknown as Parameters<typeof unsavedHandlers>[4];
    const h = unsavedHandlers(view, diary, parent, noop, cal, (d, k) => calls.push([d, k]));
    h.viewEntry({ day, base: { ...doneTask, done: false } });
    h.openParent({ key: 'k1', day, title: '已做', deleting: false, missing: false, blocked: false, task: doneTask, draft: formFor(day, doneTask) });
    h.openParent({ key: 'k2', day, title: '新任务', deleting: false, missing: false, blocked: false, draft: formFor(day, undefined, 's1') });
    expect(calls).toEqual([[day, 'done'], [day, 'done'], [day, 's1']]);
  });
});
