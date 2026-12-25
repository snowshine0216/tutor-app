import { expect, it } from 'vitest';
import { makeReader } from '../voice/reader';
import { afterQuestion, pickCompletion } from './auto-conversation';
import { navClaim, navReduce, navStart, navToken, type NavEvent, type Via } from './nav-intent-core';

// Bounded model of reading.next.listen: two lessons, a knowledge point and two questions, idle/connecting/live, auto on/off,
// and every ordered run of four events after reaching question 1. Invariants: one audio owner, and only the eligible current
// question may start listening. The decisions under test are the REAL reducer behind useNavIntent (nav-intent-core.ts), fed
// the events ReadAlong sends; the oracle below uses plain booleans, not the generation counter.
const events = ['next', 'prev', 'forward', 'back', 'read', 'end', 'fail', 'late', 'stop', 'photo', 'auto', 'turn'] as const;
type Event = typeof events[number];
type Phase = 'idle' | 'connecting' | 'live';
type Elig = { lesson: number; question: number; intent: boolean } | null;

type Pending = { end: () => void; fail: () => void };
type Sim = {
  lesson: number; question: number; auto: boolean; phase: Phase; narrating: boolean; onPoint: boolean; said: string;
  armed: boolean; elig: Elig; expected: number; starts: { lesson: number; question: number }[]; core: ReturnType<typeof navStart>;
  pending: Pending[]; reader: ReturnType<typeof makeReader>;
};

const makeSim = (phase: Phase, auto: boolean): Sim => {
  const pending: Pending[] = [];
  const reader = makeReader({
    fetchStream: async () => ({ kind: 'blob', blob: new Blob() }),
    createStreamPlayer: () => ({ isAudioRunning: () => true, play: () => undefined, finish: () => undefined, stop: () => undefined }),
    prepareAudio: () => undefined,
    audioSession: { enter: () => undefined, restore: () => undefined },
    play: () => { throw new Error('browser speech only'); },
    browser: (_t, _l, start, end, fail) => { start(); pending.push({ end, fail: fail! }); return { stop: () => {} }; },
  });
  return { lesson: 0, question: 1, auto, phase, narrating: false, onPoint: false, said: '', armed: false, elig: null, expected: 0, starts: [], core: navStart({ lesson: 'L0', question: 1 }, phase, ''), pending, reader };
};

const at = (m: Sim) => ({ lesson: `L${m.lesson}`, question: m.question });
const send = (m: Sim, e: NavEvent) => { m.core = navReduce(m.core, e); };
const idle = (m: Sim) => m.phase === 'idle';
const setPhase = (m: Sim, next: Phase, own = false) => {
  if (own && m.phase !== 'idle') send(m, { type: 'ownStop' });
  m.phase = next;
  send(m, { type: 'phase', phase: m.phase });
};
const start = (m: Sim) => { setPhase(m, 'live'); m.starts.push({ lesson: m.lesson, question: m.question }); };
const speak = (m: Sim, done?: () => void) => m.reader('Read', 'en', 'browser', () => {}, () => {},
  st => { m.narrating = st !== 'idle'; }, o => { if (o === 'completed') done?.(); });
const ordinary = (m: Sim) => afterQuestion(m.question, m.auto, () => ({ question: m.question, enabled: m.auto, idle: idle(m), start: () => start(m) }));
const ticket = (m: Sim, token: string) => afterQuestion(token, m.auto, () => ({ question: navToken(m.core), enabled: m.auto, idle: idle(m), start: () => start(m) }));

const goTo = (m: Sim, to: number, via: Via) => {
  send(m, { type: 'move' }); send(m, { type: 'go', via, auto: m.auto, to });
  const changed = to !== m.question;
  m.question = to; send(m, { type: 'render', at: at(m) });
  m.armed = via === 'next' && m.auto && changed;
  if (m.phase === 'live') { m.elig = null; return; }
  const interrupted = m.phase !== 'idle'; setPhase(m, 'idle', true);
  speak(m, pickCompletion(interrupted, undefined, ordinary(m)));
  m.elig = m.auto && !interrupted ? { lesson: m.lesson, question: m.question, intent: false } : null;
};

const readNow = (m: Sim) => {
  const claimed = navClaim(m.core);
  m.core = claimed.core;
  const interrupted = !idle(m); setPhase(m, 'idle', true);
  speak(m, pickCompletion(interrupted, claimed.token ? ticket(m, claimed.token) : undefined, ordinary(m)));
  m.elig = m.auto && (m.armed || !interrupted) ? { lesson: m.lesson, question: m.question, intent: m.armed } : null;
  m.armed = false;
};

const endNow = (m: Sim) => {
  const eligible = m.narrating && m.elig && m.auto && idle(m) && m.elig.lesson === m.lesson && m.elig.question === m.question;
  m.pending.at(-1)?.end();
  if (eligible) m.expected++;
  m.elig = null;
};

const newPhoto = (m: Sim) => {
  setPhase(m, 'idle'); m.reader('', 'en', 'browser', () => {}, () => {}, st => { m.narrating = st !== 'idle'; });
  m.lesson = 1 - m.lesson; m.question = 1; m.onPoint = false; send(m, { type: 'render', at: at(m) }); m.armed = false; m.elig = null;
};

const toggleAuto = (m: Sim) => {
  m.auto = !m.auto; send(m, { type: 'auto', auto: m.auto });
  if (!m.auto) { m.armed = false; if (m.elig?.intent) m.elig = null; }
};

const dispatch: Record<Event, (m: Sim) => void> = {
  next: (m) => { if (m.question === 1 && !m.onPoint) goTo(m, 2, 'next'); },
  prev: (m) => { if (m.question === 2) { m.question = 1; send(m, { type: 'move' }); send(m, { type: 'render', at: at(m) }); m.armed = false; } },
  forward: (m) => { if (m.onPoint) { m.onPoint = false; goTo(m, 1, 'forward'); } },
  back: (m) => { if (m.question === 1 && !m.onPoint) { m.onPoint = true; send(m, { type: 'move' }); m.armed = false; } },
  read: readNow,
  end: endNow,
  fail: (m) => { m.pending.at(-1)?.fail(); m.elig = null; },
  late: (m) => { if (m.pending.length > 1) m.pending[0].end(); },
  stop: (m) => { if (!idle(m)) { setPhase(m, 'idle'); m.armed = false; } },
  photo: newPhoto,
  auto: toggleAuto,
  turn: (m) => { if (m.phase === 'live') { m.said += 'x'; send(m, { type: 'said', said: m.said }); m.armed = false; } },
};

const simulate = (phase0: Phase, auto0: boolean, run: Event[]) => {
  const m = makeSim(phase0, auto0);
  for (const name of run) {
    dispatch[name](m);
    const where = run.join(' → ');
    if ((m.phase === 'idle' ? 0 : 1) + (m.narrating ? 1 : 0) > 1) throw new Error(`${where}: two audio owners`);
    if (m.starts.length !== m.expected) throw new Error(`${where}: expected ${m.expected} starts, got ${m.starts.length}`);
  }
};

const runsOf = (length: number): Event[][] => (length === 0 ? [[]] : events.flatMap(e => runsOf(length - 1).map(rest => [e, ...rest])));

it('reading.next.listen: bounded navigation model keeps one owner and starts only the eligible current question', { meta: { guards: ['R183.1', 'R201.3', 'R202.1'] } }, () => {
  let count = 0;
  const grid = runsOf(4);
  for (const phase of ['idle', 'connecting', 'live'] as const) for (const auto of [true, false]) {
    for (const run of grid) { simulate(phase, auto, run); count++; }
  }
  expect(count).toBe(124_416);
});
