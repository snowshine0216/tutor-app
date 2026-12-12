import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VideoHelp } from './VideoHelp';
import { pendingVideo, videoMessage } from './video';

it('makes video optional with an explicit five-second price estimate and no autoplay', () => {
  const html = renderToStaticMarkup(<VideoHelp topic="用积木摆一摆" />);
  expect(html).toContain('生成 5 秒小演示');
  expect(html).toContain('¥1.50');
  expect(html).not.toContain('autoplay');
  expect(pendingVideo({ taskId: '1', status: 'RUNNING', estimateCny: 1.5 })).toBe(true);
  expect(videoMessage({ taskId: '1', status: 'RUNNING', estimateCny: 1.5 })).toContain('接着聊');
  expect(videoMessage({ taskId: '1', status: 'FAILED', estimateCny: 1.5 })).toContain('实物');
});
