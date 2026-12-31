import { describe, it, expect, vi } from 'vitest';
import { GRADE_1, gradePack, type GradePack } from '@tutor/shared';

const state: { idx: number; bubble: string; onNoSound?: () => void; end?: (outcome: string) => void; prefsUpdates: unknown[] } = { idx: 0, bubble: '', prefsUpdates: [] };
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  const slots = [
    [{ lang: 'zh', tutorName: '喵老师', childName: '', readAloud: 'doubao', grade: 'g1', pushToTalk: true }, (v: unknown) => { state.prefsUpdates.push(v); }],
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
  readAloud: (...args: unknown[]) => { state.onNoSound = args[7] as (() => void) | undefined; 
    state.end = (outcome) => { (args[5] as ((s: string) => void) | undefined)?.('idle'); (args[6] as ((o: string) => void) | undefined)?.(outcome); }; },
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

  it('starts the wait for her answer after a reading that cut the tutor off', { meta: { guards: ['R404.44'] } }, async () => {
    state.idx = 0;
    const { TutorProvider } = await import('./tutor');
    const el = TutorProvider({ children: null }) as { props: { value: { say: (t: string, o?: { speak?: boolean; onSettled?: () => void }) => void } } };
    const settled = vi.fn();
    el.props.value.say('这些词你看一看，好吗？', { speak: true, onSettled: settled });
    state.end?.('cancelled');
    el.props.value.say('读题目', { speak: true });
    state.end?.('completed');
    expect(settled).toHaveBeenCalledOnce();
  });

  it('applySettings merges only provided keys and keeps unrelated prefs', { meta: { guards: ['R364.28'] } }, async () => {
    state.idx = 0;
    state.prefsUpdates = [];
    const { TutorProvider } = await import('./tutor');
    const el = TutorProvider({ children: null }) as { props: { value: { applySettings: (s: Record<string, unknown>) => void } } };
    el.props.value.applySettings({ childName: '小雨' });
    const updater = state.prefsUpdates[0];
    expect(typeof updater).toBe('function');
    const prev = { lang: 'en', tutorName: '喵老师', childName: '', readAloud: 'browser', grade: 'g2', pushToTalk: true };
    expect((updater as (p: typeof prev) => typeof prev)(prev)).toEqual({ ...prev, childName: '小雨' });
  });

  it('pushToTalk defaults true and updates live through applySettings', async () => {
    state.idx = 0;
    state.prefsUpdates = [];
    const { TutorProvider } = await import('./tutor');
    const el = TutorProvider({ children: null }) as { props: { value: { pushToTalk: boolean; applySettings: (s: Record<string, unknown>) => void } } };
    expect(el.props.value.pushToTalk).toBe(true);
    el.props.value.applySettings({ pushToTalk: false });
    const updater = state.prefsUpdates[0] as (p: { lang: string; tutorName: string; childName: string; readAloud: string; grade: string; pushToTalk: boolean }) => { pushToTalk: boolean };
    expect(updater({ lang: 'zh', tutorName: '喵老师', childName: '', readAloud: 'doubao', grade: 'g1', pushToTalk: true }).pushToTalk).toBe(false);
  });

  it('FLOW: 练一练 skill list uses the grade saved in settings', { meta: { guards: ['R364.38'] } }, async () => {
    const testPack: GradePack = {
      ...GRADE_1, id: 'g-test',
      skills: { math: ['测试数学技能'], chinese: ['测试语文技能'], english: ['Test English Skill'] },
    };
    state.idx = 0;
    state.prefsUpdates = [];
    const { TutorProvider } = await import('./tutor');
    const el = TutorProvider({ children: null }) as { props: { value: { applySettings: (s: Record<string, unknown>) => void } } };
    el.props.value.applySettings({ grade: 'g-test' });
    const updater = state.prefsUpdates[0] as (p: { lang: string; tutorName: string; childName: string; readAloud: string; grade: string; pushToTalk: boolean }) => { grade: string };
    const next = updater({ lang: 'zh', tutorName: '喵老师', childName: '', readAloud: 'doubao', grade: 'g1', pushToTalk: true });
    expect(gradePack(next.grade, [GRADE_1, testPack]).skills.math).toContain('测试数学技能');
    expect(gradePack(next.grade, [GRADE_1, testPack]).skills.math).not.toContain('20以内的进位加法');
  });
});
