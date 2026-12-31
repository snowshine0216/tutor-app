import { describe, expect, it } from 'vitest';
import {
  initialPttState, PTT_CANCEL_PX, PTT_HINTS, PTT_MAX_MS, PTT_MIN_MS, pttLabel, reducePtt, type PttEvent, type PttState,
} from './ptt-state';

const run = (events: readonly PttEvent[]) =>
  events.reduce<{ state: PttState; effects: string[] }>(
    (acc, ev) => { const n = reducePtt(acc.state, ev); return { state: n.state, effects: [...acc.effects, n.effect] }; },
    { state: initialPttState(), effects: [] },
  );

type Model = { state: PttState; micOpen: boolean; sent: number };
const MODEL_EVENTS: PttEvent[] = [
  { type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 50 }, { type: 'micFailed', hint: PTT_HINTS.MIC_ERROR },
  { type: 'move', y: 240 }, { type: 'move', y: 280 }, { type: 'release', now: 150 }, { type: 'release', now: 1500 },
  { type: 'autoStop', now: 60_050 }, { type: 'transcribed' }, { type: 'error', hint: PTT_HINTS.NOTHING_HEARD }, { type: 'abort' },
];

const stepModel = (m: Model, ev: PttEvent): Model => {
  const wasCancelling = m.state.phase === 'cancelling';
  const wasShort = m.state.phase === 'opening' || (m.state.phase === 'recording' && ev.type === 'release' && ev.now - m.state.recordedAt < PTT_MIN_MS);
  const { state, effect } = reducePtt(m.state, ev);
  if (effect === 'sendMic') expect([m.micOpen, wasCancelling, wasShort]).toEqual([true, false, false]);
  const micOpen = effect === 'openMic' ? true : (effect === 'closeMic' || effect === 'sendMic') ? false : m.micOpen;
  expect(micOpen).toBe(state.phase === 'opening' || state.phase === 'recording' || state.phase === 'cancelling');
  return { state, micOpen, sent: m.sent + (effect === 'sendMic' ? 1 : 0) };
};

const exploreState = (cur: Model, seen: Set<string>): Model[] => {
  const aborted = stepModel(cur, { type: 'abort' });
  expect([aborted.state.phase, aborted.micOpen]).toEqual(['idle', false]);
  return MODEL_EVENTS.flatMap((ev) => {
    const next = stepModel(cur, ev);
    const k = `${next.state.phase}:${next.micOpen}:${next.state.hint !== ''}`;
    if (seen.has(k)) return [];
    seen.add(k);
    return [next];
  });
};

describe('ptt-state (T176 PTT)', () => {
  it('follows press -> micReady -> move -> release -> transcribed flow and maps Chinese labels', () => {
    expect([PTT_CANCEL_PX, PTT_MIN_MS, PTT_MAX_MS]).toEqual([50, 300, 60_000]);
    expect([pttLabel('idle'), pttLabel('opening'), pttLabel('recording'), pttLabel('cancelling'), pttLabel('transcribing')])
      .toEqual(['按住说话', '松开发送 · 上滑取消', '松开发送 · 上滑取消', '松开取消', '正在识别…']);
    const pressed = reducePtt(initialPttState(), { type: 'press', y: 400, now: 100 });
    const ready = reducePtt(pressed.state, { type: 'micReady', now: 120 });
    const up = reducePtt(ready.state, { type: 'move', y: 400 - PTT_CANCEL_PX });
    const back = reducePtt(up.state, { type: 'move', y: 400 - PTT_CANCEL_PX + 1 });
    const sent = reducePtt(back.state, { type: 'release', now: 120 + PTT_MIN_MS });
    const done = reducePtt(sent.state, { type: 'transcribed' });
    expect([pressed.state.phase, ready.state.phase, up.state.phase, back.state.phase, sent.effect, done.state.phase])
      .toEqual(['opening', 'recording', 'cancelling', 'recording', 'sendMic', 'idle']);
  });

  it('cancels without sending on short tap, slide-up release, or release while still opening', () => {
    const openRel = run([{ type: 'press', y: 300, now: 0 }, { type: 'release', now: 800 }]);
    const shortTap = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 50 }, { type: 'release', now: 50 + PTT_MIN_MS - 1 }]);
    const slide = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 50 }, { type: 'move', y: 200 }, { type: 'release', now: 2000 }]);
    expect(openRel.state).toMatchObject({ phase: 'idle', hint: PTT_HINTS.TOO_SHORT });
    expect(shortTap.state).toMatchObject({ phase: 'idle', hint: PTT_HINTS.TOO_SHORT });
    expect(slide.state).toMatchObject({ phase: 'idle', hint: '' });
    expect([...openRel.effects, ...shortTap.effects, ...slide.effects]).not.toContain('sendMic');
  });

  it('cancels without sending when sliding up during mic startup (opening -> micReady -> release)', () => {
    const moved = run([{ type: 'press', y: 400, now: 0 }, { type: 'move', y: 320 }]);
    expect(moved.state.phase).toBe('opening');
    expect(pttLabel(moved.state)).toBe('松开取消');
    const readyThenUp = run([
      { type: 'press', y: 400, now: 0 }, { type: 'move', y: 320 },
      { type: 'micReady', now: 400 }, { type: 'release', now: 900 },
    ]);
    const relEarly = run([{ type: 'press', y: 400, now: 0 }, { type: 'move', y: 320 }, { type: 'release', now: 150 }]);
    expect(readyThenUp.state).toMatchObject({ phase: 'idle', hint: '' });
    expect(relEarly.state).toMatchObject({ phase: 'idle', hint: '' });
    expect([...readyThenUp.effects, ...relEarly.effects]).not.toContain('sendMic');
  });

  it('auto-stops and sends at 60 s when recording, cancels without sending if sliding to cancel', () => {
    const normal = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 10 }, { type: 'autoStop', now: 10 + PTT_MAX_MS }]);
    const cancelled = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 10 }, { type: 'move', y: 200 }, { type: 'autoStop', now: 10 + PTT_MAX_MS }]);
    expect([normal.state.phase, normal.effects.at(-1)]).toEqual(['transcribing', 'sendMic']);
    expect([cancelled.state.phase, cancelled.effects.at(-1)]).toEqual(['idle', 'closeMic']);
  });

  it('model test: interleaved sequences always close mic on exit and never send cancelled or short clips', () => {
    const start: Model = { state: initialPttState(), micOpen: false, sent: 0 };
    const seen = new Set<string>(['idle:false:false']);
    let frontier = [start];
    for (let depth = 0; depth < 6; depth += 1) frontier = frontier.flatMap((cur) => exploreState(cur, seen));
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });
});
