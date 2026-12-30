import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VideoHelp, pauseVideoOnHide } from './VideoHelp';
import { pendingVideo, videoMessage } from './video';

it('makes video optional with an explicit five-second price estimate and no autoplay', () => {
  const html = renderToStaticMarkup(<VideoHelp topic="用积木摆一摆" initialAvailability={{ available: true, enabled: true, estimateCny: 1.5 }} />);
  expect(html).toContain('生成 5 秒小演示');
  expect(html).toContain('¥1.50');
  expect(html).not.toContain('autoplay');
  expect(pendingVideo({ taskId: '1', status: 'RUNNING', estimateCny: 1.5 })).toBe(true);
  expect(videoMessage({ taskId: '1', status: 'RUNNING', estimateCny: 1.5 })).toContain('接着聊');
  expect(videoMessage({ taskId: '1', status: 'RUNNING', estimateCny: 1.5 }, false)).toBe('小演示正在制作，可能要等几分钟。我们可以先接着学。');
  expect(videoMessage({ taskId: '1', status: 'FAILED', estimateCny: 1.5 })).toContain('实物');
});

it('B2 (R53): shows nothing until the parent turns 视频小演示 on, but always shows a clip the voice tutor started', { meta: { guards: ['R53.3'] } }, () => {
  expect(renderToStaticMarkup(<VideoHelp topic="x" />)).toBe('');
  expect(renderToStaticMarkup(<VideoHelp topic="x" initialAvailability={{ available: true, enabled: false, estimateCny: 1.5 }} />)).toBe('');
  const started = renderToStaticMarkup(<VideoHelp topic="x" started={{ taskId: 't1', status: 'RUNNING', estimateCny: 1.5 }} />);
  expect(started).toContain('正在制作');
  expect(started).toContain('接着学'); // follow-up is off or unknown here (T145)
  expect(started).not.toContain('生成 5 秒小演示');
});

it('pauses a playing video when returning to the question list', { meta: { guards: ['R406.28'] } }, () => {
  const pause = vi.fn();
  const el = { pause } as unknown as HTMLVideoElement;
  pauseVideoOnHide(false, el);
  expect(pause).not.toHaveBeenCalled();
  pauseVideoOnHide(true, el);
  expect(pause).toHaveBeenCalledOnce();
  pauseVideoOnHide(true, null);
  expect(pause).toHaveBeenCalledOnce();
});
