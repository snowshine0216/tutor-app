import { expect, it } from 'vitest';
import { makeReader } from '../voice/reader';
import { afterQuestion, arm, claim, invalidate, NAV_START, pickCompletion, visitToken, type NavState } from './auto-conversation';

// Bounded model of reading.next.listen: two lessons, two questions, idle/connecting/live, auto on/off, and every
// ordered run of four events after reaching question 1. Invariants: one audio owner, and only the eligible current
// question may start listening. The oracle below uses plain booleans, not the generation counter under test.
const events = ['next', 'prev', 'read', 'end', 'fail', 'late', 'stop', 'photo', 'auto', 'turn'] as const;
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
  let lesson = 0, question = 1, auto = auto0, phase = phase0, narrating = false, nav: NavState = NAV_START;
  let armed = false, elig: Elig = null, expected = 0;
  const starts: { lesson: number; question: number }[] = [];
  const at = () => ({ lesson: `L${lesson}`, question });
  const start = () => { phase = 'live'; starts.push({ lesson, question }); };
  const idle = () => phase === 'idle';
  const speak = (done?: () => void) => reader('Read', 'en', 'browser', () => {}, () => {},
    s => { narrating = s !== 'idle'; }, o => { if (o === 'completed') done?.(); });
  const ordinary = () => afterQuestion(question, auto, () => ({ question, enabled: auto, idle: idle(), start }));
  const ticket = (token: string) => afterQuestion(token, auto, () => ({ question: visitToken(nav, at()), enabled: auto, idle: idle(), start }));
  const dispatch: Record<Event, () => void> = {
    next: () => {
      if (question !== 1) return;
      question = 2; nav = invalidate(nav); armed = auto;
      if (auto) nav = arm(nav, at());
      if (phase === 'live') { elig = null; return; }
      const interrupted = phase !== 'idle'; phase = 'idle';
      speak(pickCompletion(interrupted, undefined, ordinary()));
      elig = auto && !interrupted ? { lesson, question, intent: false } : null;
    },
    prev: () => { if (question === 2) { question = 1; nav = invalidate(nav); armed = false; } },
    read: () => {
      const claimed = claim(nav, at());
      nav = claimed.state;
      const interrupted = !idle(); phase = 'idle';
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
    stop: () => { if (!idle()) { phase = 'idle'; nav = invalidate(nav); armed = false; } },
    photo: () => {
      phase = 'idle'; reader('', 'en', 'browser', () => {}, () => {}, s => { narrating = s !== 'idle'; });
      lesson = 1 - lesson; question = 1; nav = invalidate(nav); armed = false; elig = null;
    },
    auto: () => { auto = !auto; if (!auto) { nav = invalidate(nav); armed = false; if (elig?.intent) elig = null; } },
    turn: () => { if (phase === 'live') { nav = invalidate(nav); armed = false; } },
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
  expect(count).toBe(60_000);
});
