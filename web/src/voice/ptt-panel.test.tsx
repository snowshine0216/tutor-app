import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PttPanel, waveHeights } from './PttPanel';
import { initialPttState, PTT_HINTS } from './ptt-state';
import { classifyEmptyHold, reportMicFailure } from './ptt-report';

const parseHeights = (html: string) => [...html.matchAll(/height:(\d+)px/g)].map((m) => Number(m[1]));

const checkPanelMarkup = () => {
  const rec = { ...initialPttState(), phase: 'recording' as const };
  const [quietBars, loudBars] = [0, 0.8].map((lvl) => parseHeights(renderToStaticMarkup(<PttPanel state={rec} level={lvl} elapsedMs={1_000} />)));
  expect([quietBars.length, loudBars.length, quietBars.every((h) => h === 8), loudBars.every((h, i) => h > quietBars[i]!)]).toEqual([7, 7, true, true]);
  const normal = renderToStaticMarkup(<PttPanel state={rec} level={0.5} elapsedMs={49_000} />);
  expect(normal).toContain('松开发送 · 上滑取消');
  expect(normal).not.toContain('还能说');
  expect(normal).not.toContain('is-cancel');
  expect(renderToStaticMarkup(<PttPanel state={rec} level={0.5} elapsedMs={55_000} />)).toContain('还能说 5 秒');
  const cancel = renderToStaticMarkup(<PttPanel state={{ ...rec, phase: 'cancelling' }} level={0.2} elapsedMs={55_000} />);
  expect(cancel).toContain('is-cancel');
  expect(cancel).toContain('松开取消');
};

describe('PttPanel & ptt-report (T189)', () => {
  it('renders moving wave heights, cancel state, and last-10-second countdown', () => {
    expect(waveHeights(0).every((h) => h === 8)).toBe(true);
    expect(waveHeights(1).some((h) => h === 38)).toBe(true);
    checkPanelMarkup();
  });

  it('classifies empty holds accurately and never returns TOO_SHORT', () => {
    expect(classifyEmptyHold('denied', false)).toEqual({ reason: 'denied', hint: PTT_HINTS.MIC_DENIED });
    expect(classifyEmptyHold('failed', false)).toEqual({ reason: 'failed', hint: PTT_HINTS.NO_SOUND });
    expect(classifyEmptyHold('opening', true)).toEqual({ reason: 'opening', hint: PTT_HINTS.MIC_OPENING });
    expect(classifyEmptyHold('ready', true)).toEqual({ reason: 'opening', hint: PTT_HINTS.MIC_OPENING });
    expect(classifyEmptyHold('ready', false)).toEqual({ reason: 'no_sound', hint: PTT_HINTS.NO_SOUND });
  });

  it('posts bounded mic report payload and swallows fetch failures', async () => {
    const okFetch = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    reportMicFailure({ reason: 'no_sound', holdMs: 999_999.7, samples: -5, audio: 'suspended' }, okFetch as typeof fetch);
    expect(okFetch).toHaveBeenCalledWith('/api/talk/mic-report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'no_sound', holdMs: 120_000, samples: 0, audio: 'suspended' }),
    });
    const failFetch = vi.fn(() => Promise.reject(new Error('offline')));
    expect(() => reportMicFailure({ reason: 'failed', holdMs: 400, samples: 0, audio: 'none' }, failFetch as typeof fetch)).not.toThrow();
    await Promise.resolve();
  });
});
