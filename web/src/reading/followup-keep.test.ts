import { afterEach, describe, expect, it, vi } from 'vitest';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EMPTY } from '../talk/captions';
import { emptyBindings } from '../figure/binding';
import type { Lesson } from '@tutor/shared';
import { keepUpdate, type Store } from '../keep';

const store = vi.hoisted(() => {
  const s = { all: {} as Store, submitting: { current: false }, locals: new Map<number, unknown>(), idx: 0 };
  const useState = (initial: unknown) => {
    const i = s.idx++;
    const cur = s.locals.has(i) ? s.locals.get(i) : initial;
    return [cur, (next: unknown) => {
      const prev = s.locals.has(i) ? s.locals.get(i) : initial;
      s.locals.set(i, typeof next === 'function' ? (next as (p: unknown) => unknown)(prev) : next);
    }];
  };
  return Object.assign(s, { useState });
});

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useRef: () => store.submitting,
  useCallback: (fn: unknown) => fn,
  useState: store.useState,
  useContext: () => ({
    get all() { return store.all; },
    set: (key: string, u: unknown, initial: unknown) => { store.all = keepUpdate(store.all, key, u as never, initial); },
    read: () => store.all,
    update: (fn: (a: Store) => Store) => { store.all = fn(store.all); },
  }),
}));
vi.mock('../tutor', () => ({ useTutor: () => ({ tutorName: '喵老师', speech: { key: '', state: 'idle' }, say: vi.fn(), stopSpeech: vi.fn() }) }));

import { FollowUp } from './FollowUp';
import { FOLLOWUP_KEY, pruneFollowUpInStore, type FollowUpMap } from './followup-keep';
import { restoreWholePage, wholePageBackup } from './question-list';

type Control = {
  children?: ReactNode; type?: string;
  onChange: (e: { target: { value: string } }) => void;
  onSubmit: (e: { preventDefault: () => void }) => void;
};
const controls = (node: ReactNode): ReactElement<Control>[] => Children.toArray(node).flatMap((child) =>
  isValidElement<Control>(child) ? [child, ...controls(child.props.children)] : []);

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  return { promise: new Promise<T>((r) => { resolve = r; }), resolve };
};

const makeChat = () => ({ phase: 'idle', captions: EMPTY, error: '', voiceStarts: 0, start: vi.fn() }) as unknown as Parameters<typeof FollowUp>[0]['chat'];
const renderFor = (id: string) => { store.idx = 0; return FollowUp({ id, n: 1, order: [1], chat: makeChat() }); };
const typeIn = (id: string, text: string) => controls(renderFor(id)).find((el) => el.type === 'input')!.props.onChange({ target: { value: text } });
const submitIn = (id: string) => controls(renderFor(id)).find((el) => el.type === 'form')!.props.onSubmit({ preventDefault: vi.fn() });
const htmlFor = (id: string) => renderToStaticMarkup(renderFor(id));
const mapKeys = () => Object.keys((store.all[FOLLOWUP_KEY] as FollowUpMap) ?? {}).sort();
const lessonOf = (id: string): Lesson => ({
  id, subject: 'english',
  questions: [{ n: 1, label: '1', sentence: 'Q?', meaning: '', prompt: '', keywords: [], options: [] }],
});

const askPending = (id: string, text: string) => {
  const reply = deferred<Response>();
  vi.stubGlobal('fetch', vi.fn(() => reply.promise));
  typeIn(id, text);
  submitIn(id);
  return reply;
};

const checkRetakeAndPrune = async () => {
  store.all = { 'read.photo': { dataUrl: 'data:image/jpeg;base64,orig', mime: 'image/jpeg' }, 'read.lesson': lessonOf('orig'), 'read.focus': '', 'read.figures': emptyBindings };
  const origReply = askPending('orig', 'orig draft');
  const backup = wholePageBackup(store.all)!;
  store.all = pruneFollowUpInStore({ ...store.all, 'read.wholePage': backup, 'read.lesson': lessonOf('close1') }, ['orig', 'close1']);
  typeIn('close1', 'close1 draft');
  origReply.resolve(new Response(JSON.stringify({ reply: 'ANSWER_FOR_ORIG' }), { status: 200 }));
  await expect.poll(() => htmlFor('orig')).toContain('ANSWER_FOR_ORIG');
  expect(htmlFor('close1')).not.toContain('ANSWER_FOR_ORIG');
  expect(htmlFor('close1')).toContain('close1 draft');
  store.all = pruneFollowUpInStore({ ...store.all, 'read.lesson': lessonOf('close2') }, ['orig', 'close2']);
  expect(mapKeys()).toEqual(['orig']);
  return backup;
};

const checkRestoreDropsLate = async (backup: NonNullable<ReturnType<typeof wholePageBackup>>) => {
  const close2Reply = askPending('close2', 'close2 q');
  store.all = restoreWholePage(store.all, backup);
  expect(mapKeys()).toEqual(['orig']);
  expect(htmlFor('orig')).toContain('ANSWER_FOR_ORIG');
  close2Reply.resolve(new Response(JSON.stringify({ reply: 'LATE_CLOSE2' }), { status: 200 }));
  await expect.poll(() => store.submitting.current).toBe(false);
  expect(htmlFor('orig')).not.toContain('LATE_CLOSE2');
  expect(mapKeys()).toEqual(['orig']);
};

afterEach(() => { store.all = {}; store.locals.clear(); store.submitting.current = false; vi.unstubAllGlobals(); });

describe('FollowUp per-lesson kept draft and history', () => {
  it('keeps draft and replies per lesson across retake, restore and tab switch, prunes to current + wholePage, and routes late replies only to their origin', { meta: { guards: ['R406.26'] } }, async () => {
    const backup = await checkRetakeAndPrune();
    await checkRestoreDropsLate(backup);
  });
});
