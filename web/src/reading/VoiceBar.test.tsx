import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VoiceBar } from './VoiceBar';

const chat = (phase: 'idle' | 'connecting' | 'live', notice = '') => ({ phase, notice, interrupt: () => undefined, stop: () => undefined });

it('R75 (D70): a silent voice chat in 拍照读题 says so (the watchdog notice), like 聊一聊', { meta: { guards: ['R75.1', 'R92.3'] } }, () => {
  const html = renderToStaticMarkup(<VoiceBar chat={chat('live', '喵老师没听到，再说一次好吗？')} />);
  expect(html).toContain('喵老师没听到，再说一次好吗？');
  expect(html).toContain('alert-banner');
  expect(html).toContain('结束语音');
  expect(renderToStaticMarkup(<VoiceBar chat={chat('live')} />)).toContain('我在听，你说吧。');
  expect(renderToStaticMarkup(<VoiceBar chat={chat('connecting')} />)).toContain('正在打开麦克风');
});

it('shows response processing and keeps stop available while connecting', () => {
  expect(renderToStaticMarkup(<VoiceBar chat={{ ...chat('live'), activity: 'thinking' }} />)).toContain('正在想一想，请稍等…');
  const connecting = renderToStaticMarkup(<VoiceBar chat={chat('connecting')} />);
  expect(connecting).toContain('disabled');
  expect(connecting).toContain('结束语音');
});
