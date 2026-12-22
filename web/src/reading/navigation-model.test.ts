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

function simulate(phase0: Phase, auto0: boolean, run: Event[]) {
  const pending: { end: () => void; fail: () => void }[] = [];
  const reader = makeReader({
    fetchAudio: async () => new Blob(),
    play: () => { throw new Error('browser speech only'); },
    browser: (_t, _l, start, end, fail) => { start(); pending.push({ end, fail: fail! }); return { stop: () => {} }; },
  });
  let lesson = 0, question = 1, auto = auto0, phase = phase0, narrating = false, onPoint = false, said = '';
  let armed = false, elig: Elig = null, expected = 0;
  const starts: { lesson: number; question: number }[] = [];
  const at = () => ({ lesson: `L${lesson}`, question });
  let core = navStart(at(), phase0, '');
  const send = (e: NavEvent) => { core = navReduce(core, e); };
  const setPhase = (next: Phase, own = false) => { if (own && phase !== 'idle') send({ type: 'ownStop' }); phase = next; send({ type: 'phase', phase }); };
  const start = () => { setPhase('live'); starts.push({ lesson, question }); };
  const idle = () => phase === 'idle';
  const speak = (done?: () => void) => reader('Read', 'en', 'browser', () => {}, () => {},
    s => { narrating = s !== 'idle'; }, o => { if (o === 'completed') done?.(); });
  const ordinary = () => afterQuestion(question, auto, () => ({ question, enabled: auto, idle: idle(), start }));
  const ticket = (token: string) => afterQuestion(token, auto, () => ({ question: navToken(core), enabled: auto, idle: idle(), start }));
  const goTo = (to: number, via: Via) => {
    send({ type: 'move' }); send({ type: 'go', via, auto, to });
    const changed = to !== question;
    question = to; send({ type: 'render', at: at() });
    armed = via === 'next' && auto && changed;
    if (phase === 'live') { elig = null; return; }
    const interrupted = phase !== 'idle'; setPhase('idle', true);
    speak(pickCompletion(interrupted, undefined, ordinary()));
    elig = auto && !interrupted ? { lesson, question, intent: false } : null;
  };
  const dispatch: Record<Event, () => void> = {
    next: () => { if (question === 1 && !onPoint) goTo(2, 'next'); },
    prev: () => { if (question === 2) { question = 1; send({ type: 'move' }); send({ type: 'render', at: at() }); armed = false; } },
    forward: () => { if (onPoint) { onPoint = false; goTo(1, 'forward'); } },
    back: () => { if (question === 1 && !onPoint) { onPoint = true; send({ type: 'move' }); armed = false; } },
    read: () => {
      const claimed = navClaim(core);
      core = claimed.core;
      const interrupted = !idle(); setPhase('idle', true);
      speak(pickCompletion(interrupted, claimed.token ? ticket(claimed.token) : undefined, ordinary()));
      elig = auto && (armed || !interrupted) ? { lesson, question, intent: armed } : null;
      armed = false;
    },
    end: () => {
      const eligible = narrating && elig && auto && idle() && elig.lesson === lesson && elig.question === question;
      pending.at(-1)?.end();
      if (eligible) expected++;
      elig = null;
    },
    fail: () => { pending.at(-1)?.fail(); elig = null; },
    late: () => { if (pending.length > 1) pending[0].end(); },
    stop: () => { if (!idle()) { setPhase('idle'); armed = false; } },
    photo: () => {
      setPhase('idle'); reader('', 'en', 'browser', () => {}, () => {}, s => { narrating = s !== 'idle'; });
      lesson = 1 - lesson; question = 1; onPoint = false; send({ type: 'render', at: at() }); armed = false; elig = null;
    },
    auto: () => { auto = !auto; send({ type: 'auto', auto }); if (!auto) { armed = false; if (elig?.intent) elig = null; } },
    turn: () => { if (phase === 'live') { said += 'x'; send({ type: 'said', said }); armed = false; } },
  };
  for (const name of run) {
    dispatch[name]();
    const where = run.join(' → ');
    if ((phase === 'idle' ? 0 : 1) + (narrating ? 1 : 0) > 1) throw new Error(`${where}: two audio owners`);
    if (starts.length !== expected) throw new Error(`${where}: expected ${expected} starts, got ${starts.length}`);
  }
}

it('reading.next.listen: bounded navigation model keeps one owner and starts only the eligible current question', () => {
  let count = 0;
  const grid = events.flatMap(a => events.flatMap(b => events.flatMap(c => events.map(d => [a, b, c, d] as Event[]))));
  for (const phase of ['idle', 'connecting', 'live'] as const) for (const auto of [true, false]) {
    for (const run of grid) { simulate(phase, auto, run); count++; }
  }
  expect(count).toBe(124_416);
});
