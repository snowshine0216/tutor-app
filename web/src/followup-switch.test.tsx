import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { Lesson } from '@tutor/shared';
import { App } from './App';
import { ApiError } from './api';
import { followupError } from './reading/FollowUp';
import { ReadAlong } from './reading/ReadAlong';
import { loadFollowup, TutorProvider } from './tutor';
import { EMPTY } from './talk/captions';
import { NO_TOOLS } from './talk/tools';

const probe = vi.hoisted(() => ({
  start: vi.fn(),
  complete: vi.fn<(completion: () => (() => void) | undefined) => void>(),
}));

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
