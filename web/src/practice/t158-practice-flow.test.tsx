import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptRow, PracticeSet } from '../api';
import type { Store } from '../keep';
import type { WorksheetDraft } from '../knowledge/worksheet-photos';

const api = vi.hoisted(() => ({ makePractice: vi.fn(), saveAttempts: vi.fn(async () => undefined) }));
const nav = vi.hoisted(() => ({ location: { pathname: '/practice', key: 'k0', state: null as unknown }, navigate: vi.fn() }));
const tutorMock = vi.hoisted(() => ({
  lang: 'zh' as const, childName: '小宝', grade: '1',
  think: vi.fn(), say: vi.fn(),
}));
const storeMock = vi.hoisted(() => ({ all: {} as Record<string, unknown> }));
const rt = vi.hoisted(() => ({
  refs: [] as { current: unknown }[], effects: [] as Array<() => unknown>, r: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useRef: (init: unknown) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++]; },
    useEffect: (fn: () => unknown) => { rt.effects.push(fn); },
  };
});
vi.mock('react-router', () => ({ useLocation: () => nav.location, useNavigate: () => nav.navigate }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../api')>()), ...api }));
vi.mock('../tutor', () => ({ useTutor: () => tutorMock }));
vi.mock('../check/LastCheck', () => ({ useLastCheck: () => ({ last: null, usedId: null, markUsed: vi.fn() }) }));
vi.mock('../keep', () => {
  const read = () => storeMock.all as Store;
  const update = (fn: (all: Store) => Store) => { storeMock.all = { ...(fn(storeMock.all as Store) as Record<string, unknown>) }; };
  const set = (k: string, u: unknown, init: unknown) => update((all) => {
    const prev = k in all ? all[k] : init;
    const val = typeof u === 'function' ? (u as (p: unknown) => unknown)(prev) : u;
    return { ...all, [k]: val };
  });
  return {
    keptValue: (all: Store, k: string, init: unknown) => (k in all ? all[k] : init),
    useKeepStore: () => ({ all: read(), read, set, update }),
    useOptionalKeepStore: () => ({ all: read(), read, set, update }),
    useKept: (k: string, init: unknown) => [k in storeMock.all ? storeMock.all[k] : init, (u: unknown) => set(k, u, init)],
  };
});

import { Practice } from '../pages/Practice';

type Node = ReactElement<{ children?: unknown; [k: string]: unknown }>;
const kids = (n: Node): unknown[] => (Array.isArray(n.props?.children) ? n.props.children : [n.props?.children]);
const findEl = (node: unknown, pred: (el: Node) => boolean): Node | undefined => {
  if (Array.isArray(node)) return node.map((c) => findEl(c, pred)).find(Boolean);
  if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
  const el = node as Node;
  if (pred(el)) return el;
  return kids(el).map((c) => findEl(c, pred)).find(Boolean);
};

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

const setOf = (skill: string): PracticeSet => ({
  setId: `s-${skill}`, subject: 'math', skill, model: 'fake-deepseek',
  items: [{ level: 1, q_zh: `${skill} 题`, q_en: `${skill} q`, answer: '2', choices: [], hint_zh: 'h' }],
});

const draftOf = (requirements: string, draftId = 'd-1'): WorksheetDraft => {
  const row: AttemptRow = { id: 'a1', ts: 1, day: '2026-12-29', source: 'homework', subject: 'math', skill: '加法', question: '1+1=', student: '1', correct: '2', right: false, err: 'careless' };
  return {
    draftId, selected: [row], count: 6, difficulty: 'progressive', requirements,
    options: { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true },
    tickedUrls: [], uploads: [],
  };
};

const render = () => { rt.r = 0; rt.effects.length = 0; return Practice() as Node; };
const runEffects = () => { for (const fx of rt.effects) fx(); };
const unmount = () => { rt.refs.length = 0; rt.r = 0; rt.effects.length = 0; };
const pickSkill = (skill: string) => {
  const picker = findEl(render(), (el) => typeof el.type === 'function' && el.type.name === 'SkillPicker')!;
  (picker.props.onPick as (s: { subject: 'math'; skill: string }) => void)({ subject: 'math', skill });
};
const clickRemake = () => {
  const head = findEl(render(), (el) => typeof el.type === 'function' && el.type.name === 'PracticeHead')!;
  (head.props.remake as () => void)();
};
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };

beforeEach(() => {
  storeMock.all = {}; rt.refs.length = 0; rt.effects.length = 0; rt.r = 0;
  nav.location = { pathname: '/practice', key: 'k0', state: null };
  nav.navigate.mockReset();
  api.makePractice.mockReset();
  tutorMock.think.mockReset(); tutorMock.say.mockReset();
});

const checkLateSuccessAcrossRemount = async () => {
  const p1 = deferred<PracticeSet>(), p2 = deferred<PracticeSet>();
  api.makePractice.mockReturnValueOnce(p1.promise).mockReturnValueOnce(p2.promise);
  storeMock.all['worksheet.draft'] = draftOf('旧要求', 'd-old');
  pickSkill('技能一');
  storeMock.all['worksheet.draft'] = draftOf('改过要求', 'd-old');
  unmount();
  pickSkill('技能二');
  p2.resolve(setOf('技能二'));
  await flush();
  tutorMock.say.mockClear(); tutorMock.think.mockClear();
  p1.resolve(setOf('技能一'));
  await flush();
  expect((storeMock.all['practice.set'] as PracticeSet).skill).toBe('技能二');
  expect([storeMock.all['practice.status'], tutorMock.say.mock.calls.length, tutorMock.think.mock.calls.length]).toEqual(['', 0, 0]);
  expect((storeMock.all['worksheet.draft'] as WorksheetDraft)?.requirements).toBe('改过要求');
};

const checkLateFailure = async () => {
  const p3 = deferred<PracticeSet>(), p4 = deferred<PracticeSet>();
  api.makePractice.mockReturnValueOnce(p3.promise).mockReturnValueOnce(p4.promise);
  pickSkill('慢失败');
  pickSkill('新成功');
  p4.resolve(setOf('新成功'));
  await flush();
  tutorMock.think.mockClear();
  p3.reject(new Error('boom'));
  await flush();
  expect([(storeMock.all['practice.set'] as PracticeSet).skill, storeMock.all['practice.status'], storeMock.all['practice.canGoBack'], tutorMock.think.mock.calls.length])
    .toEqual(['新成功', '', false, 0]);
};

const checkRemakeRefusal = async () => {
  const p5 = deferred<PracticeSet>();
  api.makePractice.mockReturnValueOnce(p5.promise);
  pickSkill('将被拒绝覆盖');
  storeMock.all['practice.photoToken'] = 'missing-token';
  storeMock.all['practice.photos'] = null;
  tutorMock.think.mockClear(); tutorMock.say.mockClear();
  clickRemake();
  expect([storeMock.all['practice.canGoBack'], tutorMock.think.mock.calls]).toEqual([true, [[false]]]);
  const refusedStatus = storeMock.all['practice.status'];
  p5.resolve(setOf('过期返回'));
  await flush();
  expect([storeMock.all['practice.set'], storeMock.all['practice.status'], storeMock.all['practice.canGoBack'], tutorMock.say.mock.calls.length])
    .toEqual([null, refusedStatus, true, 0]);
};

const checkDraftSnapshotFlow = async (draftId: string, mutate: boolean) => {
  const p = deferred<PracticeSet>();
  api.makePractice.mockReturnValueOnce(p.promise);
  storeMock.all['worksheet.draft'] = draftOf(mutate ? '旧要求' : '没改过', draftId);
  nav.location = { pathname: '/practice', key: `k-${draftId}`, state: { subject: 'math', skill: '错题', draftId } };
  render(); runEffects();
  if (mutate) storeMock.all['worksheet.draft'] = draftOf('新要求', draftId);
  p.resolve(setOf('错题'));
  await flush();
};

describe('F158.20 Practice request ownership', () => {
  it('ignores late worksheet success or failure across remount and after a pre-send refusal', { meta: { guards: ['R395.31'] } }, async () => {
    await checkLateSuccessAcrossRemount();
    await checkLateFailure();
    await checkRemakeRefusal();
  });

  it('ignores late worksheet seed from before an applySeed pre-send refusal', { meta: { guards: ['R395.32'] } }, async () => {
    const p1 = deferred<PracticeSet>();
    api.makePractice.mockReturnValueOnce(p1.promise);
    pickSkill('旧请求');
    nav.location = { pathname: '/practice', key: 'k-refused', state: { subject: 'math', skill: '带图', photoToken: 'lost' } };
    tutorMock.think.mockClear(); tutorMock.say.mockClear();
    render(); runEffects();
    expect(storeMock.all['practice.canGoBack']).toBe(true);
    const refusedMsg = storeMock.all['practice.status'];
    p1.resolve(setOf('旧请求'));
    await flush();
    expect([storeMock.all['practice.set'], storeMock.all['practice.status'], tutorMock.say.mock.calls.length]).toEqual([null, refusedMsg, 0]);
  });
});

describe('F158.21 Practice draft snapshot through page flow', () => {
  it('keeps a modified draft with the same draftId when the worksheet finishes through Practice', { meta: { guards: ['R395.33'] } }, async () => {
    await checkDraftSnapshotFlow('d-same', true);
    expect((storeMock.all['worksheet.draft'] as WorksheetDraft)?.requirements).toBe('新要求');
    await checkDraftSnapshotFlow('d-unchanged', false);
    expect(storeMock.all['worksheet.draft']).toBeNull();
  });
});
