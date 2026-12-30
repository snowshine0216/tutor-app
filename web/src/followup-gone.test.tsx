import { afterEach, expect, it, vi } from 'vitest';
import type { EffectCallback, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { Lesson } from '@tutor/shared';
import { App } from './App';
import { KeepProvider } from './keep';
import { CHILD_TABS } from './nav';
import { ReadAlong } from './reading/ReadAlong';
import { TutorProvider } from './tutor';

const providerHooks = vi.hoisted(() => ({
  current: undefined as { index: number; slots: unknown[]; effect?: EffectCallback } | undefined,
  redirectTo: undefined as string | undefined,
}));

vi.mock('react-router', async (original) => {
  const real = await original<typeof import('react-router')>();
  return {
    ...real,
    Navigate: ({ to }: { to: string }) => {
      providerHooks.redirectTo = to;
      return null;
    },
  };
});

vi.mock('react', async (original) => {
  const real = await original<typeof import('react')>();
  return {
    ...real,
    useState: (initial: unknown) => {
      const hooks = providerHooks.current;
      if (!hooks) return real.useState(initial);
      const index = hooks.index++;
      if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === 'function' ? initial() : initial;
      return [hooks.slots[index], (value: unknown) => { hooks.slots[index] = typeof value === 'function' ? value(hooks.slots[index]) : value; }];
    },
    useEffect: (effect: EffectCallback, deps?: unknown[]) => {
      if (providerHooks.current) providerHooks.current.effect = effect;
      else real.useEffect(effect, deps);
    },
  };
});

const lesson: Lesson = {
  id: 'gone-fixture', subject: 'english', points: [],
  questions: [
    { n: 1, label: '1', sentence: 'Count the pets.', meaning: '数一数宠物。', options: ['One', 'Two'], keywords: [], prompt: 'Can you count?' },
    { n: 2, label: '2', sentence: 'Pick a color.', meaning: '选一个颜色。', options: ['Red', 'Blue'], keywords: [], prompt: 'Which color?' },
  ],
};

const stubEnabledSettings = () => {
  let settingsResolved!: () => void;
  const settingsDone = new Promise<void>((resolve) => { settingsResolved = resolve; });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes('/api/settings')) {
      queueMicrotask(settingsResolved);
      return Response.json({
        settings: { uiLang: 'zh', tutorName: '喵老师', childName: '小雨', readAloud: 'browser' },
        features: { figures: false, followup: true },
      });
    }
    return Response.json({ tasks: [], records: [], tabs: [] });
  }));
  return settingsDone;
};

const makeProvider = (body: ReactNode) => {
  const hooks: NonNullable<typeof providerHooks.current> = { index: 0, slots: [] };
  const Provider = () => {
    hooks.index = 0;
    providerHooks.current = hooks;
    try { return TutorProvider({ children: body }); }
    finally { providerHooks.current = undefined; }
  };
  return { hooks, Provider };
};

const renderWithEnabledServer = async (body: ReactNode, path: string) => {
  const settingsDone = stubEnabledSettings();
  const { hooks, Provider } = makeProvider(body);
  const renderAt = (target: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[target]}><KeepProvider><Provider /></KeepProvider></MemoryRouter>);
  providerHooks.redirectTo = undefined;
  renderAt(path);
  hooks.effect!()?.();
  hooks.effect!();
  await settingsDone;
  await new Promise<void>((resolve) => setImmediate(resolve));
  const out = renderAt(path);
  return providerHooks.redirectTo ? renderAt(providerHooks.redirectTo) : out;
};

afterEach(() => { vi.unstubAllGlobals(); });

it('child tabs are 今天, 检查作业, 拍照读题, 练一练', { meta: { guards: ['R408.4'] } }, () => {
  expect(CHILD_TABS.map((t) => t.zh)).toEqual(['今天', '检查作业', '拍照读题', '练一练']);
});

it('/talk opens 今天 even when server says followup is true', { meta: { guards: ['R408.5'] } }, async () => {
  const html = await renderWithEnabledServer(<App />, '/talk');
  expect(providerHooks.redirectTo).toBe('/today');
  expect(html).not.toContain('聊一聊');
  expect(html).not.toContain('开始聊天');
  expect(html).toContain('今天');
  expect(html).toContain('今天的任务');
});

it('reading page drops follow-up controls and keeps reading controls regardless of server or localStorage', { meta: { guards: ['R408.6'] } }, async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'tutor.read.autoVoice' ? '1' : null), setItem: vi.fn() });
  const html = await renderWithEnabledServer(<ReadAlong lesson={lesson} />, '/read');
  for (const gone of ['读题追问', '>提问<', '语音追问', '自动模式']) {
    expect(html).not.toContain(gone);
  }
  for (const kept of ['题目列表', '读题目和选项', '帮我读懂', '下一题', '开启视频讲解', '记为待复习题']) {
    expect(html).toContain(kept);
  }
});

it('hides follow-up controls while preserving reading and save controls', { meta: { guards: ['R368.6'] } }, async () => {
  const html = await renderWithEnabledServer(<ReadAlong lesson={{ ...lesson, questions: [lesson.questions[0]] }} />, '/read');
  expect(html).not.toMatch(/继续提问|>提问<|语音追问|自动模式/);
  expect(html).not.toContain('答错或没听懂的题会自动记入');
  for (const label of ['读题目和选项', '帮我读懂', '开启视频讲解', '记为待复习题', '记为生词']) {
    expect(html).toContain(label);
  }
});

it('shows the exact manual review tip with follow-up gone', { meta: { guards: ['R368.15'] } }, async () => {
  const html = await renderWithEnabledServer(<ReadAlong lesson={{ ...lesson, questions: [lesson.questions[0]] }} />, '/read');
  expect(html).toContain('>想复习的题可以记到「学习情况」。生词保存在「知识库」。</p>');
});
