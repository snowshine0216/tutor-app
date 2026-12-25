import { expect, it } from 'vitest';
import { makeReader } from '../voice/reader';
import { afterQuestion } from './auto-conversation';

const actions = ['read', 'replace', 'toggle', 'stop', 'end', 'fail', 'late'] as const;
type Action = typeof actions[number];

const stubStream = {
  fetchStream: async () => ({ kind: 'blob' as const, blob: new Blob() }),
  createStreamPlayer: () => ({ isAudioRunning: () => true, play: () => undefined, finish: () => undefined, stop: () => undefined }),
  prepareAudio: () => undefined,
  audioSession: { enter: () => undefined, restore: () => undefined },
};

function exercise(sequence: Action[]) {
  const pending: { end: () => void; fail: () => void }[] = [];
  const read = makeReader({
    ...stubStream,
    play: () => { throw new Error('browser speech only'); },
    browser: (_text, _lang, start, end, fail) => {
      start();
      pending.push({ end, fail: fail! });
      return { stop: () => {} };
    },
  });
  let question = 1, enabled = true, starts = 0;
  let eligible = false, expected = 0;
  const state = () => ({ question, enabled, idle: starts === 0, start: () => { starts++; } });
  for (const action of sequence) {
    if (action === 'toggle') enabled = !enabled;
    if (action === 'replace') { question++; eligible = false; }
    if (action === 'read' || action === 'stop') {
      eligible = action === 'read' && enabled;
      const done = afterQuestion(question, enabled, state);
      read(action === 'read' ? 'Read' : '', 'en', 'browser', () => {}, () => {}, undefined,
        outcome => { if (outcome === 'completed') done?.(); });
    }
    if (action === 'late' && pending.length > 1) pending[0].end();
    if (action === 'end' || action === 'fail') {
      if (eligible && action === 'end' && enabled) expected = 1;
      eligible = false;
      pending.at(-1)?.[action]();
    }
    if (starts !== expected) throw new Error(sequence.join(' → ') + ' expected ' + expected + ' starts, got ' + starts);
  }
}

it('models natural completion, interruption and stale callbacks across short read sequences', { meta: { guards: ['R147.1'] } }, () => {
  let count = 0;
  for (const a of actions) for (const b of actions) for (const c of actions) for (const d of actions) {
    exercise([a, b, c, d]);
    count++;
  }
  expect(count).toBe(2401);
});
