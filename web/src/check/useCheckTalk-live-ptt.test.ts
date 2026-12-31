import { afterEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  pushToTalk: true,
  refs: [] as Array<{ current: unknown }>,
  refIdx: 0,
  effects: [] as Array<() => unknown>,
  captured: [] as Array<{ pushToTalk?: boolean }>,
}));

vi.mock('react', () => ({
  useState: (v: unknown) => [typeof v === 'function' ? (v as () => unknown)() : v, vi.fn()],
  useRef: (init: unknown) => {
    const idx = state.refIdx++;
    if (!state.refs[idx]) state.refs[idx] = { current: init };
    return state.refs[idx];
  },
  useEffect: (fn: () => unknown) => { state.effects.push(fn); },
}));
vi.mock('../tutor', () => ({
  useTutor: () => ({ say: vi.fn(), stopSpeech: vi.fn(), pushToTalk: state.pushToTalk }),
}));
vi.mock('./check-controller', () => ({
  initialTalkView: () => ({ message: '', busy: true, retry: false, messages: [] }),
  createCheckController: (_target: unknown, run: { pushToTalk?: boolean }) => {
    state.captured.push(run);
    return { start: vi.fn(), leave: vi.fn(), visibility: vi.fn() };
  },
}));

const target = () => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() });
const renderHook = (call: () => void) => { state.refIdx = 0; state.effects = []; call(); };

afterEach(() => vi.unstubAllGlobals());

const checkLiveGetter = (mount: () => void) => {
  state.pushToTalk = true; state.refs = []; state.captured = [];
  renderHook(mount);
  const stop = state.effects[0]?.() as (() => void) | undefined;
  state.pushToTalk = false;
  renderHook(mount);
  expect(state.captured[0]?.pushToTalk).toBe(false);
  stop?.();
};

it('F3: useTalkSession and useCheckTalk expose live pushToTalk via getter after mount', async () => {
  vi.stubGlobal('document', target());
  vi.stubGlobal('window', target());
  const { useCheckTalk, useTalkSession } = await import('./useCheckTalk');
  const create = (run: { pushToTalk?: boolean }) => {
    state.captured.push(run);
    return { start: vi.fn(), leave: vi.fn(), visibility: vi.fn() };
  };
  checkLiveGetter(() => { useTalkSession(create, 'k1', 'prep'); });
  checkLiveGetter(() => { useCheckTalk({ checkId: 'c1', item: 0 }, { answer: vi.fn(), written: vi.fn() }); });
});
