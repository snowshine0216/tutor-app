import { readFileSync } from 'node:fs';
import type { PointerEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { pttHandlers, PushToTalkButton } from './PushToTalkButton';
import { initialPttState, PTT_HINTS, reducePtt, type PttEvent } from './ptt-state';
import { transcribeTalk } from './usePushToTalk';

const ptr = (pointerId: number, clientY: number) => ({
  pointerId, clientY, pointerType: 'touch', button: 0, preventDefault: vi.fn(),
  currentTarget: { setPointerCapture: vi.fn() },
} as unknown as PointerEvent<HTMLButtonElement>);

const runSecondTouchCancel = () => {
  let state = initialPttState();
  const effects: string[] = [];
  const owner = { current: null as number | null };
  const dispatch = (ev: PttEvent) => { const n = reducePtt(state, ev); state = n.state; effects.push(n.effect); };
  const h = () => pttHandlers(state.phase, false, dispatch, owner);
  vi.setSystemTime(1_000);
  h().onPointerDown(ptr(1, 400));
  dispatch({ type: 'micReady', now: Date.now() });
  h().onPointerMove(ptr(1, 335));
  expect(state.phase).toBe('cancelling');
  vi.setSystemTime(1_600);
  h().onPointerDown(ptr(2, 400)); h().onPointerMove(ptr(2, 400));
  h().onPointerUp(ptr(2, 400)); h().onPointerCancel(ptr(2, 400));
  expect([state.phase, owner.current]).toEqual(['cancelling', 1]);
  h().onPointerUp(ptr(1, 335));
  expect([state.phase, owner.current]).toEqual(['idle', null]);
  expect(effects).not.toContain('sendMic');
};

describe('PushToTalkButton & transcribeTalk (T176 PTT)', () => {
  it('renders 按住说话 button with disabled state and applies iPad touch/selection CSS rules', () => {
    const html = renderToStaticMarkup(<PushToTalkButton onText={vi.fn()} />);
    expect(html).toContain('按住说话');
    expect(html).toContain('ptt-btn');

    const disabledHtml = renderToStaticMarkup(<PushToTalkButton disabled onText={vi.fn()} />);
    expect(disabledHtml).toContain('disabled=""');

    const css = readFileSync(new URL('./ptt.css', import.meta.url), 'utf8');
    for (const rule of ['touch-action: none', 'user-select: none', '-webkit-user-select: none', '-webkit-touch-callout: none', 'bottom: calc(100% + 12px)']) {
      expect(css).toContain(rule);
    }
  });

  it('ignores a second touch so sliding finger 1 to cancel cannot be overridden or sent', () => {
    vi.useFakeTimers();
    try { runSecondTouchCancel(); } finally { vi.useRealTimers(); }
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
