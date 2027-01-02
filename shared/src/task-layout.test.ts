import { describe, expect, it } from 'vitest';
import {
  applyOrderToTasks,
  compareTasksInSection,
  compareTaskTitle,
  computeKeyReorder,
  computeReorder,
  groupTasksForDay,
  isValidSectionName,
  RESERVED_SECTION_NAMES,
  type TaskLayoutItem,
  type TaskSection,
} from './task-layout';

const item = (id: string, title: string, over: Partial<TaskLayoutItem> = {}): TaskLayoutItem => ({
  id, title, done: false, sectionId: null, manualOrder: null, ...over,
});

const section = (id: string, name: string, sort: number): TaskSection => ({ id, name, sort });

const makeRng = (seed: number) => {
  const s = { v: seed >>> 0 };
  return (n: number): number => {
    s.v = (Math.imul(s.v, 1664525) + 1013904223) >>> 0;
    return Math.floor((s.v / 2 ** 32) * n);
  };
};

const sign = (n: number) => (n < 0 ? -1 : n > 0 ? 1 : 0);

const randomItems = (seed: number): TaskLayoutItem[] => {
  const r = makeRng(seed);
  const titles = ['口算2', '口算10', 'ab', 'AB', '阅读', '英语', 'a1', 'a2', 'a10', '背诵', '阅读'];
  const orders: (number | null)[] = [null, null, 0, 1, 2, 5];
  return Array.from({ length: 18 }, (_, i) => item(`id-${i}`, titles[r(titles.length)], { manualOrder: orders[r(orders.length)] }));
};

const checkTransitive = (items: readonly TaskLayoutItem[], cmp: (a: TaskLayoutItem, b: TaskLayoutItem) => number, a: TaskLayoutItem, b: TaskLayoutItem) => {
  for (const c of items) {
    if (cmp(a, b) <= 0 && cmp(b, c) <= 0) expect(cmp(a, c)).toBeLessThanOrEqual(0);
  }
};

const checkStrictWeak = (items: readonly TaskLayoutItem[], cmp: (a: TaskLayoutItem, b: TaskLayoutItem) => number) => {
  for (const a of items) {
    expect(cmp(a, a)).toBe(0);
    for (const b of items) {
      expect(sign(cmp(a, b)) + sign(cmp(b, a))).toBe(0);
      checkTransitive(items, cmp, a, b);
    }
  }
};

describe('isValidSectionName', () => {
  it('accepts trimmed 1..30 char non-reserved names', () => {
    expect(isValidSectionName('晨读')).toBe(true);
    expect(isValidSectionName('  数学巩固  ')).toBe(true);
    expect(isValidSectionName('a'.repeat(30))).toBe(true);
  });

  it('rejects empty, whitespace, >30 chars, and reserved names', () => {
    expect(RESERVED_SECTION_NAMES).toEqual(['待完成', '已完成']);
    ['', '   ', 'a'.repeat(31), '待完成', ' 已完成 '].forEach((n) => expect(isValidSectionName(n), n).toBe(false));
  });
});

describe('comparators', () => {
  it('sorts Chinese pinyin, English case-insensitive, and natural numbers', () => {
    const list = [item('1', '口算10'), item('2', '口算2'), item('3', 'b2'), item('4', 'A10'), item('5', 'a2'), item('6', '拼音')];
    expect(list.toSorted(compareTaskTitle).map((t) => t.title)).toEqual(['口算2', '口算10', '拼音', 'a2', 'A10', 'b2']);
  });

  it('tie-breaks collator-equal titles by raw title then id', () => {
    const list = [item('b', 'ab'), item('a', 'ab'), item('c', 'AB')];
    expect(list.toSorted(compareTaskTitle).map((t) => `${t.title}:${t.id}`)).toEqual(['AB:c', 'ab:a', 'ab:b']);
  });

  it('puts manualOrder ascending ahead of null tasks sorted alphabetically', () => {
    const list = [item('1', 'A'), item('2', 'Z', { manualOrder: 0 }), item('3', 'B', { manualOrder: 2 }), item('4', 'M')];
    expect(list.toSorted(compareTasksInSection).map((t) => t.id)).toEqual(['2', '3', '1', '4']);
  });

  it('satisfies strict weak ordering over randomized inputs', () => {
    const items = randomItems(42);
    checkStrictWeak(items, compareTaskTitle);
    checkStrictWeak(items, compareTasksInSection);
  });
});

describe('groupTasksForDay', () => {
  it('groups active tasks by section, preserves empty custom sections, and puts orphan sectionIds in todo', () => {
    const secs = [section('s2', '晚间', 2), section('s1', '晨读', 1), section('s3', '空分区', 3)];
    const tasks = [
      item('t1', '朗读', { sectionId: 's1' }),
      item('t2', '口算', { sectionId: 'missing' }),
      item('t3', '跳绳', { sectionId: null }),
      item('t4', '背诵', { sectionId: 's1', manualOrder: 0 }),
      item('t5', '睡前故事', { sectionId: 's2' }),
    ];
    const { todo, custom, done } = groupTasksForDay(tasks, secs);
    expect(todo.tasks.map((t) => t.id)).toEqual(['t2', 't3']);
    expect(custom.map((c) => [c.id, c.name, c.tasks.map((t) => t.id)])).toEqual([
      ['s1', '晨读', ['t4', 't1']], ['s2', '晚间', ['t5']], ['s3', '空分区', []],
    ]);
    expect(done.tasks).toEqual([]);
  });

  it('groups done tasks alphabetically across sections and restores original section/order when unchecked', () => {
    const secs = [section('s1', '晨读', 1)];
    const tasks = [
      item('t1', '口算10', { done: true, sectionId: 's1', manualOrder: 2 }),
      item('t2', '口算2', { done: true, sectionId: null, manualOrder: 0 }),
      item('t3', '朗读', { done: false, sectionId: 's1', manualOrder: 0 }),
    ];
    const doneGroup = groupTasksForDay(tasks, secs);
    expect(doneGroup.done.tasks.map((t) => t.id)).toEqual(['t2', 't1']);
    expect(doneGroup.custom[0].tasks.map((t) => t.id)).toEqual(['t3']);
    const restored = groupTasksForDay(tasks.map((t) => (t.id === 't1' ? { ...t, done: false } : t)), secs);
    expect(restored.done.tasks.map((t) => t.id)).toEqual(['t2']);
    expect(restored.custom[0].tasks.map((t) => t.id)).toEqual(['t3', 't1']);
  });
});

describe('computeReorder and applyOrderToTasks', () => {
  it('reorders within a section and clamps targetIndex', () => {
    const tasks = [item('a', 'A'), item('b', 'B'), item('c', 'C')];
    expect(computeReorder(tasks, [], 'a', null, 2)).toEqual({ sectionId: null, orderedIds: ['b', 'c', 'a'], movedId: 'a' });
    expect(computeReorder(tasks, [], 'c', null, -5)).toEqual({ sectionId: null, orderedIds: ['c', 'a', 'b'], movedId: 'c' });
    expect(computeReorder(tasks, [], 'b', null, -1)).toEqual({ sectionId: null, orderedIds: ['b', 'a', 'c'], movedId: 'b' });
    expect(computeReorder(tasks, [], 'a', null, 99)).toEqual({ sectionId: null, orderedIds: ['b', 'c', 'a'], movedId: 'a' });
  });

  it('sorts done tasks alphabetically even when manualOrder is reversed', () => {
    const tasks = [
      item('z', 'Zebra', { done: true, manualOrder: 0 }),
      item('a', 'Alpha', { done: true, manualOrder: 5 }),
    ];
    const { done } = groupTasksForDay(tasks, []);
    expect(done.tasks.map((t) => t.id)).toEqual(['a', 'z']);
  });

  it('computes keyboard reorder within and across sections including empty custom sections', () => {
    const secs = [section('s1', '空分区', 1), section('s2', '晚练', 2)];
    const tasks = [item('a', 'A'), item('b', 'B'), item('c', 'C', { sectionId: 's2' }), item('d', 'D', { done: true })];
    expect(computeKeyReorder(tasks, secs, 'a', -1)).toBeNull();
    expect(computeKeyReorder(tasks, secs, 'a', 1)).toEqual({ sectionId: null, orderedIds: ['b', 'a'], movedId: 'a' });
    expect(computeKeyReorder(tasks, secs, 'b', 1)).toEqual({ sectionId: 's1', orderedIds: ['b'], movedId: 'b' });
    expect(computeKeyReorder(tasks, secs, 'c', -1)).toEqual({ sectionId: 's1', orderedIds: ['c'], movedId: 'c' });
    expect(computeKeyReorder(tasks, secs, 'c', 1)).toBeNull();
    expect(computeKeyReorder(tasks, secs, 'd', -1)).toBeNull();
  });

  it('moves an active task into another or empty custom section', () => {
    const secs = [section('s1', '晨读', 1), section('s2', '空', 2)];
    const tasks = [item('a', 'A'), item('b', 'B', { sectionId: 's1' }), item('c', 'C', { sectionId: 's1' })];
    expect(computeReorder(tasks, secs, 'a', 's1', 1)).toEqual({ sectionId: 's1', orderedIds: ['b', 'a', 'c'], movedId: 'a' });
    expect(computeReorder(tasks, secs, 'a', 's2', 0)).toEqual({ sectionId: 's2', orderedIds: ['a'], movedId: 'a' });
  });

  it('rejects unknown, done, or missing target section', () => {
    const tasks = [item('a', 'A'), item('d', 'D', { done: true })];
    expect(computeReorder(tasks, [], 'missing', null, 0)).toBeNull();
    expect(computeReorder(tasks, [], 'd', null, 0)).toBeNull();
    expect(computeReorder(tasks, [], 'a', 'missing-sec', 0)).toBeNull();
  });

  it('applies dense manualOrder and sectionId without mutating unrelated tasks', () => {
    const tasks = [item('a', 'A'), item('b', 'B'), item('x', 'X', { sectionId: 's9', manualOrder: 4 })];
    const next = applyOrderToTasks(tasks, 's1', ['b', 'a']);
    expect(next).toEqual([
      item('a', 'A', { sectionId: 's1', manualOrder: 1 }),
      item('b', 'B', { sectionId: 's1', manualOrder: 0 }),
      item('x', 'X', { sectionId: 's9', manualOrder: 4 }),
    ]);
    expect(tasks[0].sectionId).toBeNull();
  });
});
