import { describe, expect, it } from 'vitest';
import {
  initialPttState, PTT_CANCEL_PX, PTT_HINTS, PTT_MAX_MS, PTT_MIN_MS,
  pttCountdown, pttLabel, reducePtt, type PttEvent, type PttState,
} from './ptt-state';

const run = (events: readonly PttEvent[]) =>
  events.reduce<{ state: PttState; effects: string[] }>(
    (acc, ev) => { const n = reducePtt(acc.state, ev); return { state: n.state, effects: [...acc.effects, n.effect] }; },
    { state: initialPttState(), effects: [] },
  );

type Model = { state: PttState; holdOpen: boolean; pressedAt: number | null; sent: number };
const MODEL_EVENTS: PttEvent[] = [
  { type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 50 }, { type: 'micReady', now: 450 },
  { type: 'micFailed', hint: PTT_HINTS.MIC_DENIED },
  { type: 'move', y: 240 }, { type: 'move', y: 280 },
  { type: 'release', now: 150 }, { type: 'release', now: 300 }, { type: 'release', now: 1500 },
  { type: 'autoStop', now: 60_050 }, { type: 'transcribed' }, { type: 'error', hint: PTT_HINTS.NOTHING_HEARD }, { type: 'abort' },
];

const isHolding = (phase: PttState['phase']) => phase === 'opening' || phase === 'recording' || phase === 'cancelling';

const checkReleaseHint = (m: Model, ev: PttEvent, next: PttState, effect: string) => {
  if (ev.type !== 'release' || !isHolding(m.state.phase) || m.pressedAt === null) return;
  const heldMs = ev.now - m.pressedAt;
  if (heldMs >= PTT_MIN_MS) expect(next.hint).not.toBe(PTT_HINTS.TOO_SHORT);
  if (m.state.phase === 'opening') expect(effect).toBe('none');
};

const stepModel = (m: Model, ev: PttEvent): Model => {
  const wasCancelling = m.state.phase === 'cancelling';
  const wasOpening = m.state.phase === 'opening';
  const heldMs = ev.type === 'release' && m.pressedAt !== null ? ev.now - m.pressedAt : null;
  const { state, effect } = reducePtt(m.state, ev);
  checkReleaseHint(m, ev, state, effect);
  if (effect === 'sendMic') {
    expect(m.holdOpen).toBe(true);
    expect([wasCancelling, wasOpening]).toEqual([false, false]);
    if (heldMs !== null) expect(heldMs).toBeGreaterThanOrEqual(PTT_MIN_MS);
  }
  const openingReleased = m.state.phase === 'opening' && ev.type === 'release';
  const holdOpen = effect === 'openMic' ? true : (effect === 'closeMic' || effect === 'sendMic' || openingReleased) ? false : m.holdOpen;
  const pressedAt = ev.type === 'press' && m.state.phase === 'idle' ? ev.now : isHolding(state.phase) ? m.pressedAt : null;
  expect(holdOpen).toBe(isHolding(state.phase));
  return { state, holdOpen, pressedAt, sent: m.sent + (effect === 'sendMic' ? 1 : 0) };
};

const exploreState = (cur: Model, seen: Set<string>): Model[] => {
  const aborted = stepModel(cur, { type: 'abort' });
  expect([aborted.state.phase, aborted.holdOpen]).toEqual(['idle', false]);
  return MODEL_EVENTS.flatMap((ev) => {
    const next = stepModel(cur, ev);
    const k = `${next.state.phase}:${next.holdOpen}:${next.pressedAt}:${next.state.hint}`;
    if (seen.has(k)) return [];
    seen.add(k);
    return [next];
  });
};

describe('ptt-state (T189 HOLD)', () => {
  it('follows press -> micReady -> move -> release -> transcribed flow and maps Chinese labels', () => {
    expect([PTT_CANCEL_PX, PTT_MIN_MS, PTT_MAX_MS]).toEqual([50, 300, 60_000]);
    expect([pttLabel('idle'), pttLabel('opening'), pttLabel('recording'), pttLabel('cancelling'), pttLabel('transcribing')])
      .toEqual(['按住说话', '松开发送 · 上滑取消', '松开发送 · 上滑取消', '松开取消', '正在识别…']);
    const pressed = reducePtt(initialPttState(), { type: 'press', y: 400, now: 100 });
    const ready = reducePtt(pressed.state, { type: 'micReady', now: 120 });
    const up = reducePtt(ready.state, { type: 'move', y: 400 - PTT_CANCEL_PX });
    const back = reducePtt(up.state, { type: 'move', y: 400 - PTT_CANCEL_PX + 1 });
    const sent = reducePtt(back.state, { type: 'release', now: 100 + PTT_MIN_MS });
    const done = reducePtt(sent.state, { type: 'transcribed' });
    expect([pressed.state.phase, ready.state.phase, up.state.phase, back.state.phase, sent.effect, done.state.phase])
      .toEqual(['opening', 'recording', 'cancelling', 'recording', 'sendMic', 'idle']);
  });

  it('never reports too short for a hold >= 300 ms, even while opening or when mic becomes ready late', { meta: { guards: ['R409.1'] } }, () => {
    expect(PTT_HINTS.TOO_SHORT).toBe('说话时间太短，按住再说一次。');
    expect(PTT_HINTS.MIC_OPENING).toBe('麦克风刚打开，再按住说一次。');
    expect(PTT_HINTS.MIC_DENIED).toBe('还没有允许用麦克风，请爸爸妈妈打开，也可以先打字。');
    expect(PTT_HINTS.NO_SOUND).toBe('没有录到声音，再按住说一次。');
    const openLong = run([{ type: 'press', y: 300, now: 0 }, { type: 'release', now: 800 }]);
    const lateReady = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 500 }, { type: 'release', now: 600 }]);
    const openShort = run([{ type: 'press', y: 300, now: 0 }, { type: 'release', now: 299 }]);
    expect(openLong.state).toMatchObject({ phase: 'idle', hint: PTT_HINTS.MIC_OPENING });
    expect(openLong.effects).toEqual(['openMic', 'none']);
    expect(lateReady.state.phase).toBe('transcribing');
    expect(lateReady.effects.at(-1)).toBe('sendMic');
    expect(openShort.state).toMatchObject({ phase: 'idle', hint: PTT_HINTS.TOO_SHORT });
    expect(openShort.effects).toEqual(['openMic', 'none']);
  });

  it('cancels without sending on short tap or slide-up release', () => {
    const shortTap = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 50 }, { type: 'release', now: PTT_MIN_MS - 1 }]);
    const slide = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 50 }, { type: 'move', y: 200 }, { type: 'release', now: 2000 }]);
    expect(shortTap.state).toMatchObject({ phase: 'idle', hint: PTT_HINTS.TOO_SHORT });
    expect(slide.state).toMatchObject({ phase: 'idle', hint: '' });
    expect([...shortTap.effects, ...slide.effects]).not.toContain('sendMic');
  });

  it('cancels without sending when sliding up during mic startup without aborting opening', () => {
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
    expect(relEarly.effects).toEqual(['openMic', 'none', 'none']);
    expect([...readyThenUp.effects, ...relEarly.effects]).not.toContain('sendMic');
  });

  it('auto-stops and sends at 60 s when recording, cancels without sending if sliding to cancel', () => {
    const normal = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 10 }, { type: 'autoStop', now: 10 + PTT_MAX_MS }]);
    const cancelled = run([{ type: 'press', y: 300, now: 0 }, { type: 'micReady', now: 10 }, { type: 'move', y: 200 }, { type: 'autoStop', now: 10 + PTT_MAX_MS }]);
    expect([normal.state.phase, normal.effects.at(-1)]).toEqual(['transcribing', 'sendMic']);
    expect([cancelled.state.phase, cancelled.effects.at(-1)]).toEqual(['idle', 'closeMic']);
  });

  it('shows countdown only in the last 10 seconds of the 60 second limit', () => {
    expect(pttCountdown(0)).toBeNull();
    expect(pttCountdown(49_999)).toBeNull();
    expect(pttCountdown(50_000)).toBe(10);
    expect(pttCountdown(50_001)).toBe(10);
    expect(pttCountdown(55_000)).toBe(5);
    expect(pttCountdown(59_100)).toBe(1);
    expect(pttCountdown(60_000)).toBeNull();
  });

  it('model test: interleaved sequences never give TOO_SHORT for >= 300 ms holds, never abort opening, and close on exit', () => {
    const start: Model = { state: initialPttState(), holdOpen: false, pressedAt: null, sent: 0 };
    const seen = new Set<string>(['idle:false:null:']);
    let frontier = [start];
    for (let depth = 0; depth < 6; depth += 1) frontier = frontier.flatMap((cur) => exploreState(cur, seen));
    expect(seen.size).toBeGreaterThanOrEqual(8);
  });
});
