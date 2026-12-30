import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PushToTalkButton } from './PushToTalkButton';
import { PTT_HINTS } from './ptt-state';
import { transcribeTalk } from './usePushToTalk';

describe('PushToTalkButton & transcribeTalk (T176 PTT)', () => {
  it('renders 按住说话 button with disabled state and applies iPad touch/selection CSS rules', () => {
    const html = renderToStaticMarkup(<PushToTalkButton onText={vi.fn()} />);
    expect(html).toContain('按住说话');
    expect(html).toContain('ptt-btn');

    const disabledHtml = renderToStaticMarkup(<PushToTalkButton disabled onText={vi.fn()} />);
    expect(disabledHtml).toContain('disabled=""');

    const css = readFileSync(new URL('./ptt.css', import.meta.url), 'utf8');
    for (const rule of ['touch-action: none', 'user-select: none', '-webkit-user-select: none', '-webkit-touch-callout: none']) {
      expect(css).toContain(rule);
    }
  });

  it('transcribeTalk maps 200 text, 422 nothing_heard, and errors to friendly hints', async () => {
    const okFetch = vi.fn(async () => new Response(JSON.stringify({ text: '13 减 8 等于 5' }), { status: 200 }));
    expect(await transcribeTalk('YWJj', 'sess-1', new AbortController().signal, okFetch as typeof fetch))
      .toEqual({ ok: true, text: '13 减 8 等于 5' });
    expect(okFetch).toHaveBeenCalledWith('/api/talk/transcribe', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ audio: 'YWJj', ref: 'sess-1' }),
    }));

    const emptyFetch = vi.fn(async () => new Response(JSON.stringify({ code: 'nothing_heard' }), { status: 422 }));
    expect(await transcribeTalk('YWJj', undefined, new AbortController().signal, emptyFetch as typeof fetch))
      .toEqual({ ok: false, hint: PTT_HINTS.NOTHING_HEARD });

    const failFetch = vi.fn(async () => new Response(JSON.stringify({ code: 'speech_failed' }), { status: 502 }));
    expect(await transcribeTalk('YWJj', undefined, new AbortController().signal, failFetch as typeof fetch))
      .toEqual({ ok: false, hint: PTT_HINTS.SEND_ERROR });
  });
});
