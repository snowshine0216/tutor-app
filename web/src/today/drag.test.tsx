import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Task, TaskSection } from './api';
import { task } from './fixtures.test-helper';
import { TaskCard } from './TaskCard';
import { computeKeyMove, edgeScrollDelta, findDropTarget } from './useTaskDrag';

const noop = () => undefined;
const actions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, close: noop, retry: noop };
const sec1: TaskSection = { id: 's1', name: '晨读', sort: 1 };
const sec2: TaskSection = { id: 's2', name: '空分区', sort: 2 };
const mkTask = (id: string, title: string, over: Partial<Task> = {}): Task => ({
  ...task, id, title, sectionId: null, manualOrder: null, done: false, ...over,
});

const rect = (top: number, height: number): DOMRect =>
  ({ top, bottom: top + height, height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) });

const fakeRoot = (sections: { id: string; top: number; height: number; cards: { id: string; top: number; height: number }[] }[]) => ({
  querySelectorAll: () => sections.map((s) => ({
    getAttribute: (name: string) => (name === 'data-section-drop' ? s.id : null),
    getBoundingClientRect: () => rect(s.top, s.height),
    querySelectorAll: () => s.cards.map((c) => ({
      getAttribute: (name: string) => (name === 'data-task-card' ? c.id : null),
      getBoundingClientRect: () => rect(c.top, c.height),
    })),
  })),
}) as unknown as ParentNode;

describe('drag hit testing and keyboard reorder', () => {
  it('computes intra-section and empty custom section drop targets from bounding rects', () => {
    const root = fakeRoot([
      { id: 'default', top: 0, height: 200, cards: [{ id: 'a', top: 20, height: 60 }, { id: 'b', top: 100, height: 60 }] },
      { id: 's2', top: 220, height: 80, cards: [] },
    ]);
    expect(findDropTarget(50, 30, 'a', root)).toEqual({ sectionId: null, index: 0 });
    expect(findDropTarget(50, 150, 'a', root)).toEqual({ sectionId: null, index: 1 });
    expect(findDropTarget(50, 250, 'a', root)).toEqual({ sectionId: 's2', index: 0 });
    expect(findDropTarget(50, 500, 'a', root)).toBeNull();
  });

  it('computes keyboard ArrowUp/ArrowDown moves within and across sections including empty sections (B8)', () => {
    const tasks = [mkTask('a', 'A'), mkTask('b', 'B'), mkTask('c', 'C', { sectionId: 's2' }), mkTask('d', 'D', { done: true })];
    expect(computeKeyMove(tasks, [sec1, sec2], 'a', -1)).toBeNull();
    expect(computeKeyMove(tasks, [sec1, sec2], 'a', 1)).toEqual({ sectionId: null, orderedIds: ['b', 'a'], movedId: 'a' });
    expect(computeKeyMove(tasks, [sec1, sec2], 'b', 1)).toEqual({ sectionId: 's1', orderedIds: ['b'], movedId: 'b' });
    expect(computeKeyMove(tasks, [sec1, sec2], 'c', -1)).toEqual({ sectionId: 's1', orderedIds: ['c'], movedId: 'c' });
    expect(computeKeyMove(tasks, [sec1, sec2], 'c', 1)).toBeNull();
    expect(computeKeyMove(tasks, [sec1, sec2], 'd', -1)).toBeNull();
  });
});

const mockDragEnv = () => {
  vi.resetModules();
  vi.doMock('react', async () => {
    const actual = await vi.importActual<typeof import('react')>('react');
    return { ...actual, useRef: <T,>(v: T) => ({ current: v }), useState: <T,>(v: T) => [v, vi.fn()] as const, useEffect: vi.fn() };
  });
  const origDoc = globalThis.document;
  const origRaf = globalThis.requestAnimationFrame;
  globalThis.document = fakeRoot([{ id: 'default', top: 0, height: 200, cards: [{ id: 'a', top: 20, height: 60 }, { id: 'b', top: 100, height: 60 }] }]) as unknown as Document;
  globalThis.requestAnimationFrame = () => 1;
  return () => { globalThis.document = origDoc; globalThis.requestAnimationFrame = origRaf; vi.doUnmock('react'); vi.resetModules(); };
};

describe('TaskCard drag handle visibility and disabled state', () => {
  const drag = (disabled = false) => ({
    disabled, dragging: false,
    onPointerDown: noop, onPointerMove: noop, onPointerUp: noop, onPointerCancel: noop, onKeyDown: noop,
  });

  it('renders drag handle on active cards and omits it on done cards', () => {
    const activeHtml = renderToStaticMarkup(<TaskCard task={mkTask('a', '口算练习')} actions={actions} open={false} drag={drag(false)} />);
    expect(activeHtml).toContain('aria-label="拖动排序：口算练习"');
    expect(activeHtml).toContain('data-task-card="a"');
    expect(activeHtml).toContain('data-section-id="default"');
    const doneHtml = renderToStaticMarkup(<TaskCard task={mkTask('d', '背诵', { done: true })} actions={actions} open={false} drag={drag(false)} />);
    expect(doneHtml).not.toContain('today-drag-handle');
    expect(doneHtml).not.toContain('data-task-card');
  });

  it('disables drag handle when locked or editing', () => {
    const html = renderToStaticMarkup(<TaskCard task={mkTask('a', '口算练习')} actions={actions} open={false} drag={drag(true)} />);
    expect(html).toContain('class="today-drag-handle"');
    expect(html).toMatch(/disabled=""/);
  });

  it('starts pointer drag on touch input and commits reorder on drop', async () => {
    const cleanup = mockDragEnv();
    const onReorder = vi.fn();
    try {
      const { useTaskDrag: hook } = await import('./useTaskDrag');
      const handle = hook({ tasks: [mkTask('a', 'A'), mkTask('b', 'B')], sections: [], disabled: false, onReorder }).bindHandle(mkTask('a', 'A'));
      handle.onPointerDown({ pointerType: 'touch', button: 0, pointerId: 1, clientX: 50, clientY: 30, currentTarget: { setPointerCapture: vi.fn() } } as never);
      handle.onPointerMove({ pointerId: 1, clientX: 50, clientY: 150 } as never);
      handle.onPointerUp({ pointerId: 1, clientX: 50, clientY: 150 } as never);
      expect(onReorder).toHaveBeenCalledWith({ sectionId: null, orderedIds: ['b', 'a'], movedId: 'a' });
    } finally { cleanup(); }
  });

  it('computes viewport edge auto-scroll deltas for top, bottom, and middle zones', () => {
    expect(edgeScrollDelta(0, 800)).toBeLessThan(0);
    expect(edgeScrollDelta(32, 800)).toBeLessThan(0);
    expect(edgeScrollDelta(400, 800)).toBe(0);
    expect(edgeScrollDelta(768, 800)).toBeGreaterThan(0);
    expect(edgeScrollDelta(800, 800)).toBeGreaterThan(0);
    expect(edgeScrollDelta(10, 0)).toBe(0);
  });

  it('ignores pointer movement below threshold and triggers reorder on ArrowUp keydown', async () => {
    const cleanup = mockDragEnv();
    const onReorder = vi.fn();
    const preventDefault = vi.fn();
    try {
      const { useTaskDrag: hook } = await import('./useTaskDrag');
      const dragApi = hook({ tasks: [mkTask('a', 'A'), mkTask('b', 'B')], sections: [], disabled: false, onReorder });
      const handleA = dragApi.bindHandle(mkTask('a', 'A'));
      handleA.onPointerDown({ pointerType: 'mouse', button: 0, pointerId: 2, clientX: 50, clientY: 30, currentTarget: { setPointerCapture: vi.fn() } } as never);
      handleA.onPointerMove({ pointerId: 2, clientX: 50, clientY: 33 } as never);
      handleA.onPointerUp({ pointerId: 2, clientX: 50, clientY: 33 } as never);
      expect(onReorder).not.toHaveBeenCalled();
      dragApi.bindHandle(mkTask('b', 'B')).onKeyDown({ key: 'ArrowUp', preventDefault } as never);
      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(onReorder).toHaveBeenCalledWith({ sectionId: null, orderedIds: ['b', 'a'], movedId: 'b' });
    } finally { cleanup(); }
  });
});
