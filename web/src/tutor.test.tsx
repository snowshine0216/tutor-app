import { describe, it, expect, vi } from 'vitest';

const state: { idx: number; bubble: string; onNoSound?: () => void; prefsUpdates: unknown[] } = { idx: 0, bubble: '', prefsUpdates: [] };
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  const slots = [
    [{ lang: 'zh', tutorName: '喵老师', childName: '', readAloud: 'doubao', grade: 'g1' }, (v: unknown) => { state.prefsUpdates.push(v); }],
    ['', (v: string) => { state.bubble = v; }],
    ['idle', () => undefined],
    [{ key: '', state: 'idle' }, () => undefined],
  ];
  return {
    ...actual,
    useState: (v: unknown) => (state.idx < slots.length ? slots[state.idx++] : [v, () => undefined]),
    useRef: (v: unknown) => ({ current: v }),
    useEffect: () => undefined,
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
  };
});
vi.mock('./voice/playback', () => ({
  readAloud: (...args: unknown[]) => { state.onNoSound = args[7] as (() => void) | undefined; },
}));
vi.mock('./api', () => ({ getSettings: async () => ({ settings: {} }) }));

describe('TutorProvider no-sound bubble language', () => {
  it('FAIL: no-sound bubble uses the UI language, not the line language', async () => {
    state.idx = 0;
    const { TutorProvider } = await import('./tutor');
    const el = TutorProvider({ children: null }) as { props: { value: { say: (t: string, o?: { speak?: boolean; lang?: 'zh' | 'en' }) => void } } };
    el.props.value.say('Hello there', { speak: true, lang: 'en' });
    state.onNoSound?.();
    expect(state.bubble).toBe('没有声音，请再点一次。');
  });

  it('applySettings merges only provided keys and keeps unrelated prefs', { meta: { guards: ['R364.28'] } }, async () => {
    state.idx = 0;
    state.prefsUpdates = [];
    const { TutorProvider } = await import('./tutor');
    const el = TutorProvider({ children: null }) as { props: { value: { applySettings: (s: Record<string, unknown>) => void } } };
    el.props.value.applySettings({ childName: '小雨' });
    const updater = state.prefsUpdates[0];
    expect(typeof updater).toBe('function');
    const prev = { lang: 'en', tutorName: '喵老师', childName: '', readAloud: 'browser', grade: 'g2' };
    expect((updater as (p: typeof prev) => typeof prev)(prev)).toEqual({ ...prev, childName: '小雨' });
  });
});
