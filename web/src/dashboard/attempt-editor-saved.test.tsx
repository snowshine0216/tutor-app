import type { FormEvent, ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptRow } from '../api';
import type { Photo } from '../photo';

const api = vi.hoisted(() => ({ call: vi.fn(), putAttemptPhoto: vi.fn(), deleteAttemptPhoto: vi.fn(), post: vi.fn() }));
vi.mock('../api', () => api);

const rt = vi.hoisted(() => ({
  states: [] as unknown[], refs: [] as { current: unknown }[], s: 0, r: 0,
}));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: (init: unknown) => {
      const i = rt.s++;
      if (!(i in rt.states)) rt.states[i] = typeof init === 'function' ? (init as () => unknown)() : init;
      const set = (next: unknown) => { rt.states[i] = typeof next === 'function' ? (next as (p: unknown) => unknown)(rt.states[i]) : next; };
      return [rt.states[i], set];
    },
    useRef: (init: unknown) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++]; },
    useEffect: () => undefined,
  };
});

import { AttemptEditor } from './AttemptEditor';
import { AttemptPhotoField } from './AttemptPhotoField';

const baseRow: AttemptRow = {
  id: 'a1', ts: 1, day: '2026-12-25', source: 'practice', subject: 'math', skill: '加法',
  question: '6 + 7 =', student: '12', correct: '13', right: false, err: 'careless',
};
const samplePhoto: Photo = { base64: 'NEWBASE64', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,NEWBASE64' };

type Node = ReactElement<{ children?: unknown; [k: string]: unknown }>;
const kids = (n: Node): unknown[] => (Array.isArray(n.props?.children) ? n.props.children : [n.props?.children]);
const findEl = (node: unknown, pred: (el: Node) => boolean): Node | undefined => {
  if (Array.isArray(node)) return node.map((c) => findEl(c, pred)).find(Boolean);
  if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
  const el = node as Node;
  if (pred(el)) return el;
  return kids(el).map((c) => findEl(c, pred)).find(Boolean);
};
const fakeEvent = { preventDefault: () => undefined } as FormEvent;

const resetMocks = () => {
  rt.states.length = 0; rt.refs.length = 0; rt.s = 0; rt.r = 0;
  api.call.mockReset().mockResolvedValue({ saved: 1 });
  api.putAttemptPhoto.mockReset();
  api.deleteAttemptPhoto.mockReset();
};

const renderEditor = (calls: { close: number; saved: number; refresh: number }) => {
  rt.s = 0; rt.r = 0;
  return AttemptEditor({ row: baseRow, close: () => { calls.close += 1; }, saved: () => { calls.saved += 1; }, refresh: () => { calls.refresh += 1; } }) as Node;
};

const mount = () => {
  const calls = { close: 0, saved: 0, refresh: 0 };
  const setStudent = (student: string) => {
    const fields = findEl(renderEditor(calls), (el) => typeof el.type === 'function' && el.type.name === 'EditorFields')!;
    (fields.props.onChange as (v: AttemptRow) => void)({ ...(fields.props.value as AttemptRow), student });
  };
  const setPhoto = (ev: { type: 'replace'; photo: Photo } | { type: 'undo' }) => {
    (findEl(renderEditor(calls), (el) => el.type === AttemptPhotoField)!.props.onChange as (e: unknown) => void)(ev);
  };
  const submit = async () => {
    await (renderEditor(calls).props.onSubmit as (e: FormEvent) => Promise<void>)(fakeEvent);
    await new Promise((r) => setTimeout(r, 0));
  };
  const patchedStudents = () => api.call.mock.calls.map((c) => (JSON.parse(String(c[1].body)) as AttemptRow).student);
  return { calls, setStudent, setPhoto, submit, patchedStudents };
};

beforeEach(resetMocks);

const startWithPhotoFailure = async () => {
  resetMocks();
  api.putAttemptPhoto.mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce({ photo: { url: '/api/photos/x.jpg' } });
  const ed = mount();
  ed.setStudent('11');
  ed.setPhoto({ type: 'replace', photo: samplePhoto });
  await ed.submit();
  expect(ed.patchedStudents()).toEqual(['11']);
  return ed;
};

const checkRevertSendsPatch = async () => {
  const ed = await startWithPhotoFailure();
  expect(ed.calls).toEqual({ close: 0, saved: 0, refresh: 0 });
  ed.setStudent('12');
  await ed.submit();
  expect(ed.patchedStudents()).toEqual(['11', '12']);
  expect(ed.calls.saved).toBe(1);
};

const checkUndoRefreshesList = async () => {
  const ed = await startWithPhotoFailure();
  ed.setPhoto({ type: 'undo' });
  await ed.submit();
  expect(ed.calls.close).toBe(1);
  expect(ed.calls.refresh).toBe(1);
};

const checkRevertAndUndoSendsPatch = async () => {
  const ed = await startWithPhotoFailure();
  ed.setStudent('12');
  ed.setPhoto({ type: 'undo' });
  await ed.submit();
  expect(ed.patchedStudents()).toEqual(['11', '12']);
  expect(ed.calls.saved).toBe(1);
};

describe('AttemptEditor compares with last saved text (item C)', () => {
  it('PAGE: after PATCH succeeds and picture fails, reverting text sends PATCH and undoing picture refreshes on close', { meta: { guards: ['R321.7'] } }, async () => {
    await checkRevertSendsPatch();
    await checkUndoRefreshesList();
    await checkRevertAndUndoSendsPatch();
  });
});
