import { describe, it, expect, vi } from 'vitest';

const state: { bubble: string; onNoSound?: () => void } = { bubble: '' };
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  let idx = 0;
  const slots = [
    [{ lang: 'zh', tutorName: '喵老师', childName: '', readAloud: 'doubao' }, () => undefined],
    ['', (v: string) => { state.bubble = v; }],
    ['idle', () => undefined],
    [{ key: '', state: 'idle' }, () => undefined],
  ];
  return {
    ...actual,
    useState: (v: unknown) => (idx < slots.length ? slots[idx++] : [v, () => undefined]),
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
    const { TutorProvider } = await import('./tutor');
    const el = TutorProvider({ children: null }) as { props: { value: { say: (t: string, o?: { speak?: boolean; lang?: 'zh' | 'en' }) => void } } };
    el.props.value.say('Hello there', { speak: true, lang: 'en' });
    state.onNoSound?.();
    expect(state.bubble).toBe('没有声音，请再点一次。');
  });
});
