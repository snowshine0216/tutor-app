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
  it('T107 review #7: a read that completes while pending starts nothing, then starts once when the upload settles', () => {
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
