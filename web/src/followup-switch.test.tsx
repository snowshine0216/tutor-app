import { afterEach, expect, it, vi } from 'vitest';
import type { EffectCallback, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { Lesson } from '@tutor/shared';
import { App } from './App';
import { ApiError } from './api';
import { KeepProvider } from './keep';
import { followupError } from './reading/FollowUp';
import { ReadAlong } from './reading/ReadAlong';
import { loadFollowup, TutorProvider } from './tutor';
import { EMPTY } from './talk/captions';
import { NO_TOOLS } from './talk/tools';

const probe = vi.hoisted(() => ({
  start: vi.fn(),
  complete: vi.fn<(completion: () => (() => void) | undefined) => void>(),
}));

const providerHooks = vi.hoisted(() => ({
  current: undefined as { index: number; slots: unknown[]; effect?: EffectCallback } | undefined,
}));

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

vi.mock('./talk/useVoiceChat', () => ({
  useVoiceChat: () => ({ phase: 'idle', captions: EMPTY, tools: NO_TOOLS, start: probe.start }),
}));

vi.mock('./reading/ReadButton', async (original) => {
  const real = await original<typeof import('./reading/ReadButton')>();
  return {
    ...real,
    ReadButton: (props: Parameters<typeof real.ReadButton>[0]) => {
      if (props.completion) probe.complete(props.completion);
      return <real.ReadButton {...props} />;
    },
  };
});

const render = (body: React.ReactNode, path = '/read') =>
  renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><TutorProvider>{body}</TutorProvider></MemoryRouter>);

const lesson: Lesson = {
  id: 'fixture', subject: 'english', points: [],
  questions: [{ n: 1, sentence: 'Count the pets.', meaning: '数一数宠物。', options: ['One', 'Two'], keywords: [], prompt: 'Can you count?' }],
};

afterEach(() => { vi.unstubAllGlobals(); probe.start.mockClear(); probe.complete.mockClear(); });

it('keeps the Talk tab and page hidden while settings are pending', { meta: { guards: ['R368.5'] } }, () => {
  const html = render(<App />, '/talk');
  expect(html).not.toContain('聊一聊');
  expect(html).not.toContain('开始聊天');
});

it('hides follow-up controls before settings while preserving reading and save controls', { meta: { guards: ['R368.6'] } }, () => {
  const html = render(<ReadAlong lesson={lesson} />);
  expect(html).not.toMatch(/继续提问|>提问<|语音追问|自动模式/);
  expect(html).not.toContain('答错或没听懂的题会自动记入');
  for (const label of ['读题目和选项', '看整句意思', '开启视频讲解', '记为待复习题', '记为生词']) {
    expect(html).toContain(label);
  }
});

it('shows the exact manual review tip with follow-up off', { meta: { guards: ['R368.15'] } }, () => {
  const html = render(<ReadAlong lesson={lesson} />);
  expect(html).toContain('>想复习的题可以记到「学习情况」。生词保存在「知识库」。</p>');
});

it('ignores saved auto mode before settings without overwriting the choice', { meta: { guards: ['R368.7'] } }, () => {
  const storage = { getItem: vi.fn(() => '1'), setItem: vi.fn() };
  vi.stubGlobal('localStorage', storage);
  render(<ReadAlong lesson={lesson} />);
  expect(probe.complete).toHaveBeenCalledTimes(1);
  probe.complete.mock.calls[0][0]()?.();
  expect(probe.start).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
});

it('shows the finish-first message to a page left open before the switch was turned off', { meta: { guards: ['R368.8'] } }, () => {
  expect(followupError(new ApiError(403, { code: 'followup_off' }))).toBe('先把作业写完，再来检查吧。');
});

it('counts failed settings and an older server without the switch as off', { meta: { guards: ['R368.10'] } }, async () => {
  const apply = vi.fn();
  const answer = (features?: object) => vi.stubGlobal('fetch', vi.fn(async () => Response.json({ settings: { uiLang: 'zh' }, features })));
  answer({ figures: false, followup: true });
  expect(await loadFollowup(apply)).toBe(true);
  answer();
  expect(await loadFollowup(apply)).toBe(false);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
  expect(await loadFollowup(apply)).toBe(false);
  expect(apply).toHaveBeenCalledTimes(2);
});

// The SSR tests run the provider's effect setup, cleanup and setup in StrictMode order.
const settingsPage = (body: ReactNode, path = '/read') => {
  const hooks: NonNullable<typeof providerHooks.current> = { index: 0, slots: [] };
  const Provider = () => {
    hooks.index = 0;
    providerHooks.current = hooks;
    try { return TutorProvider({ children: body }); }
    finally { providerHooks.current = undefined; }
  };
  const html = () => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><KeepProvider><Provider /></KeepProvider></MemoryRouter>);
  html();
  hooks.effect!()?.();
  hooks.effect!();
  return html;
};

const settingsReply = (followup: unknown, childName: string) =>
  Response.json({ settings: { uiLang: 'zh', tutorName: '喵老师', childName, readAloud: 'browser' }, features: { followup } });

const deferredResponse = () => {
  let resolve!: (response: Response) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<Response>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

const settingsRequests = () => {
  const older = deferredResponse();
  const newer = deferredResponse();
  const fetch = vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
  vi.stubGlobal('fetch', fetch);
  return { older, newer, fetch };
};

const expectFollowupOff = (html: string) => {
  expect(html).toContain('读题目和选项');
  expect(html).not.toMatch(/聊一聊|继续提问|>提问<|语音追问|自动模式/);
};

it('ignores older enabled settings and keeps saved auto mode off', { meta: { guards: ['R368.16'] } }, async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'tutor.read.autoVoice' ? '1' : null });
  const { older, newer, fetch } = settingsRequests();
  const html = settingsPage(<><App /><ReadAlong lesson={lesson} /></>);
  expect(fetch).toHaveBeenCalledTimes(2);
  newer.resolve(settingsReply(false, '最新设置'));
  await expect.poll(html).toContain('最新设置');
  expectFollowupOff(html());
  older.resolve(settingsReply(true, '过时设置'));
  await new Promise<void>(resolve => setImmediate(resolve));
  const page = html();
  probe.complete.mock.lastCall![0]()?.();
  expect.soft(probe.start).not.toHaveBeenCalled();
  expect.soft(page).toContain('最新设置');
  expectFollowupOff(page);
});

it('keeps Talk open after an older settings request fails', { meta: { guards: ['R368.17'] } }, async () => {
  const { older, newer } = settingsRequests();
  const html = settingsPage(<App />, '/talk');
  newer.resolve(settingsReply(true, '最新设置'));
  await expect.poll(html).toContain('开始聊天');
  older.reject(new Error('offline'));
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(html()).toContain('开始聊天');
});

it('treats a non-boolean follow-up value as off on the page', { meta: { guards: ['R368.18'] } }, async () => {
  const { older, newer } = settingsRequests();
  const html = settingsPage(<><App /><ReadAlong lesson={lesson} /></>);
  older.resolve(settingsReply(false, '过时设置'));
  newer.resolve(settingsReply('true', '最新设置'));
  await expect.poll(html).toContain('最新设置');
  expectFollowupOff(html());
});
