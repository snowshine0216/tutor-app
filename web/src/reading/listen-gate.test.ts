// T107 review #7(a): automatic listening waits for the current occurrence's crop binding to settle (staged, explicitly
// missing, or failed with a retry), then starts exactly once; it never starts for a question she has left.
import { describe, expect, it } from 'vitest';
import { afterQuestion } from './auto-conversation';
import { createGate } from './listen-gate';
import { slotSettled } from '../figure/notice';
import { arm, claim, NAV_START, visitToken } from './auto-conversation';

const setup = (settled: boolean) => {
  const gate = createGate(settled);
  const view = { question: 1, enabled: true, idle: true, starts: 0 };
  const done = (q = 1) => afterQuestion(q, true, () => ({ ...view, start: () => { view.starts++; } }), gate);
  return { gate, view, done };
};

describe('T107 review #7: the mic does not start while the crop upload is pending', () => {
  it('T107 review #7: slotSettled is false only while a crop is proposed or uploading', () => {
    expect(['proposed', 'staging'].map((status) => slotSettled({ status }))).toEqual([false, false]);
    expect(['staged', 'missing', 'failed'].map((status) => slotSettled({ status }))).toEqual([true, true, true]);
    expect(slotSettled(undefined)).toBe(true);
  });
  it('T107 review #7: a read that completes while pending starts nothing, then starts once when the upload settles', { meta: { guards: ['R196.3'] } }, () => {
    const t = setup(false);
    t.done()!();
    expect(t.view.starts).toBe(0);
    t.gate.set(true);
    expect(t.view.starts).toBe(1);
    t.gate.set(false); t.gate.set(true);
    expect(t.view.starts).toBe(1);
  });
  it('T107 review #7: an upload that fails settles the gate too (a retry is offered), and listening starts', () => {
    const t = setup(false);
    t.done()!();
    t.gate.set(slotSettled({ status: 'failed' }));
    expect(t.view.starts).toBe(1);
  });
  it('T107 review #7: two completions while pending still start listening exactly once', () => {
    const t = setup(false);
    t.done()!(); t.done()!();
    t.gate.set(true);
    expect(t.view.starts).toBe(1);
  });
  it('T107 review #7: leaving the question, turning auto off or an already-live chat cancels the deferred start', () => {
    for (const change of [{ question: 2 }, { enabled: false }, { idle: false }]) {
      const t = setup(false);
      t.done()!();
      Object.assign(t.view, change);
      t.gate.set(true);
      expect(t.view.starts).toBe(0);
    }
  });
  it('T107 review #7: a settled binding starts at once, as before', () => {
    const t = setup(true);
    t.done()!();
    expect(t.view.starts).toBe(1);
  });
  it('T107 review #7 (fix A): a claimed 下一题 visit is still one-use when its start is deferred', () => {
    const s0 = arm(NAV_START, { lesson: 'L', question: 2 });
    const first = claim(s0, { lesson: 'L', question: 2 });
    expect(first.token).toBe(visitToken(s0, { lesson: 'L', question: 2 }));
    expect(claim(first.state, { lesson: 'L', question: 2 }).token).toBeUndefined();
    const t = setup(false);
    const live = { token: first.token!, starts: 0 };
    afterQuestion(first.token!, true, () => ({ question: live.token, enabled: true, idle: true, start: () => { live.starts++; } }), t.gate)!();
    t.gate.set(true); t.gate.set(true);
    expect(live.starts).toBe(1);
  });
});

// T107 review N5: a held start belongs to one playback generation; every invalidation cancels it.
describe('T107 review N5: a held start never survives an invalidation', () => {
  it('T107 review N5: complete while pending, auto off, auto on, then settle starts nothing', { meta: { guards: ['R205.1'] } }, () => {
    const t = setup(false);
    t.done()!();
    t.view.enabled = false; t.gate.cancel();
    t.view.enabled = true;
    t.gate.set(true);
    expect(t.view.starts).toBe(0);
  });
  it('T107 review N5: a playback begun before an invalidation does not start when it completes later, settled or not', { meta: { guards: ['R205.2'] } }, () => {
    for (const settled of [true, false]) {
      const t = setup(settled);
      const done = t.done()!;
      t.gate.cancel();
      done();
      t.gate.set(true);
      expect(t.view.starts, String(settled)).toBe(0);
    }
  });
  it('T107 review N5: a start from a playback after the invalidation is still current', () => {
    const t = setup(false);
    t.gate.cancel();
    t.done()!();
    t.gate.set(true);
    expect(t.view.starts).toBe(1);
  });
  it('T107 review N5: dropping the held start (a new playback, a question or a chat change) leaves the generation alone', () => {
    const t = setup(false);
    t.done()!();
    t.gate.drop();
    t.gate.set(true);
    expect(t.view.starts).toBe(0);
    t.done()!();
    t.gate.set(false); t.gate.set(true);
    expect(t.view.starts).toBe(1);
  });
  it('T107 review N5: with nothing pending the gate passes a settled completion straight through', () => {
    const t = setup(true);
    t.done()!(); t.gate.drop(); t.gate.set(true);
    expect(t.view.starts).toBe(1);
  });
});
