// T107 review N5: bounded model of the listen gate. Every ordered run of up to five events from: a playback begins (play),
// it completes (end), the crop upload goes pending or settles, auto toggles, the question changes, the child speaks, an explicit
// stop, a new photo, the chat phase changes, unmount. The oracle is a plain flag table (below), not the generation counter.
import { expect, it } from 'vitest';
import { afterQuestion } from './auto-conversation';
import { createGate } from './listen-gate';

const events = ['play', 'end', 'pend', 'settle', 'auto', 'nav', 'turn', 'stop', 'photo', 'phase', 'unmount'] as const;
type Event = typeof events[number];

// Which events invalidate what. KILLS: playbacks already begun and the held start are void. RELEASES: only the held start is.
const KILLS: readonly Event[] = ['auto', 'turn', 'photo', 'unmount'];

type Play = { question: number; valid: boolean };
type Oracle = { settled: boolean; auto: boolean; question: number; idle: boolean; play?: Play; held?: Play; starts: number };
type Real = { gate: ReturnType<typeof createGate>; view: { question: number; enabled: boolean; idle: boolean; starts: number };
  done?: () => void };

const fires = (o: Oracle, p?: Play) => !!p && p.valid && o.auto && o.idle && p.question === o.question;
const fire = (o: Oracle, p?: Play): Oracle => (fires(o, p) ? { ...o, starts: o.starts + 1, idle: false } : o);

const oracle = (o: Oracle, e: Event): Oracle => {
  if (KILLS.includes(e)) return { ...o, auto: e === 'auto' ? !o.auto : o.auto, play: o.play && { ...o.play, valid: false }, held: undefined };
  if (e === 'play') return { ...o, play: o.auto ? { question: o.question, valid: true } : undefined };
  if (e === 'pend') return { ...o, settled: false };
  if (e === 'settle') return { ...fire({ ...o, settled: true }, o.held), held: undefined };
  if (e === 'end') return o.settled ? { ...fire(o, o.play), play: undefined } : { ...o, held: o.play ?? o.held, play: undefined };
  const next = e === 'nav' ? { ...o, question: o.question === 1 ? 2 : 1 } : e === 'phase' ? { ...o, idle: !o.idle } : o;
  return { ...next, held: undefined };
};

const real = (r: Real, e: Event): Real => {
  const { gate, view } = r;
  const handlers: Record<Event, () => Real> = {
    play: () => ({ ...r, done: afterQuestion(view.question, view.enabled, () => ({ ...view, start: () => { view.starts++; view.idle = false; } }), gate) }),
    end: () => { r.done?.(); return { ...r, done: undefined }; },
    pend: () => { gate.set(false); return r; },
    settle: () => { gate.set(true); return r; },
    auto: () => { view.enabled = !view.enabled; gate.cancel(); return r; },
    nav: () => { view.question = view.question === 1 ? 2 : 1; gate.drop(); return r; },
    turn: () => { gate.cancel(); return r; },
    stop: () => { gate.drop(); return r; },
    photo: () => { gate.cancel(); return r; },
    phase: () => { view.idle = !view.idle; gate.drop(); return r; },
    unmount: () => { gate.cancel(); return r; },
  };
  return handlers[e]();
};

const runsOf = (length: number): Event[][] => (length === 0 ? [[]] : events.flatMap(e => runsOf(length - 1).map(rest => [e, ...rest])));

const simulate = (run: Event[]) => {
  let o: Oracle = { settled: true, auto: true, question: 1, idle: true, starts: 0 };
  let r: Real = { gate: createGate(true), view: { question: 1, enabled: true, idle: true, starts: 0 } };
  run.forEach((e, i) => {
    o = oracle(o, e); r = real(r, e);
    if (r.view.starts !== o.starts) throw new Error(`${run.slice(0, i + 1).join(' → ')}: expected ${o.starts} starts, got ${r.view.starts}`);
  });
};

it('T107 review N5: bounded model: a start fires only for a current playback, never after an invalidation', { meta: { guards: ['R205.5'] } }, () => {
  const runs = runsOf(5);
  runs.forEach(simulate);
  expect(runs).toHaveLength(11 ** 5);
});
