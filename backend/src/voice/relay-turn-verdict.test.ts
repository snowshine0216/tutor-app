// T128 part 6 (VOICE): verdict survival on unanswered speech, supersession and say turn marking.
import { describe, expect, it } from 'vitest';
import type { ChosenNotes } from '../memory/notes';
import { beVerb, defer, mathNote, openReading, openTalk, parseRaw, runReadingDuringPick, waitResults } from './relay-turn-fixtures';

const expectKeptWrong = (out: Record<string, unknown>, shape: Record<string, unknown>) => {
  expect(out).toMatchObject(shape);
  expect(out).not.toHaveProperty('notes');
  expect(out).not.toHaveProperty('stale');
  expect(String(out.next)).not.toMatch(/notes 是学习记录/);
};

const runTwoVerdictsSameQ = async () => {
  const first = defer<ChosenNotes>();
  const second = defer<ChosenNotes>();
  let calls = 0;
  const h = await openReading({ notes: () => ((calls += 1) === 1 ? first.promise : second.promise) });
  h.f.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } }]);
  h.f.emit().toolCalls?.([{ callId: 'c2', name: 'check_answer', args: { n: 1, answer: 'a. am' } }]);
  second.resolve({ via: 'pick', notes: [beVerb] });
  await waitResults(h.f.raw, 1);
  first.resolve({ via: 'pick', notes: [beVerb] });
  await waitResults(h.f.raw, 2);
  const byId = Object.fromEntries(parseRaw(h.f.raw).map((r) => [r.callId, r.output]));
  await h.relay.onClose();
  return byId;
};

describe('verdict survival and say turn marking (part 6)', () => {
  it('VOICE: talk record_attempt keeps wrong verdict without notes or note sentence when she says 嗯？ during pick', { meta: { guards: ['R331.4'] } }, async () => {
    const gate = defer<ChosenNotes>();
    const h = await openTalk(() => gate.promise);
    h.f.emit().toolCalls?.([{ callId: 'p1', name: 'make_practice', args: { skill: '加法' } }]);
    await waitResults(h.f.raw, 1);
    h.f.emit().toolCalls?.([{ callId: 'r1', name: 'record_attempt', args: { source: 'practice', id: 1, answer: '12' } }]);
    h.f.emit().userText?.('嗯？', true);
    gate.resolve({ via: 'pick', notes: [mathNote] });
    await waitResults(h.f.raw, 2);
    expectKeptWrong(parseRaw(h.f.raw)[1].output, { id: 1, right: false, tries: 1 });
    await h.relay.onClose();
  });

  it('VOICE: reading check_answer keeps wrong verdict without notes or note sentence when she says 嗯？ during pick', { meta: { guards: ['R331.5'] } }, async () => {
    const res = await runReadingDuringPick(
      { callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } },
      (h) => { h.f.emit().userText?.('嗯？', true); },
    );
    expectKeptWrong(res.output, { checked: true, n: 1, right: false, her_answer: 'a. am', correct_answer: 'b. is' });
  });

  it('VOICE: reading keeps right verdict in one batch with a slow tool when she says something unanswered during pick', { meta: { guards: ['R331.6'] } }, async () => {
    const gate = defer<ChosenNotes>();
    const h = await openReading({ notes: () => gate.promise });
    h.f.emit().toolCalls?.([
      { callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'b. is' } },
      { callId: 'm1', name: 'get_method', args: { n: 1 } },
    ]);
    h.f.emit().userText?.('这题讲个故事吧', true);
    gate.resolve({ via: 'pick', notes: [beVerb] });
    await waitResults(h.f.raw, 2);
    const [verdict, method] = parseRaw(h.f.raw);
    expect(verdict.output).toMatchObject({ checked: true, n: 1, right: true, correct_answer: 'b. is' });
    expect(method.output).toEqual({ stale: true, next: expect.stringMatching(/新/) });
    await h.relay.onClose();
  });

  it('VOICE: repeating the same answer or delivering a newer verdict for the same question first makes the older verdict stale', { meta: { guards: ['R331.7'] } }, async () => {
    const repeated = await runReadingDuringPick(
      { callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } },
      (h) => { h.f.emit().userText?.('a. am', true); },
    );
    expect(repeated.output).toMatchObject({ stale: true });
    expect(repeated.output).not.toHaveProperty('right');
    expect(repeated.output).not.toHaveProperty('correct_answer');
    const byId = await runTwoVerdictsSameQ();
    expect(byId.c1).toEqual({ stale: true, next: expect.stringMatching(/新/) });
    expect(byId.c2).toMatchObject({ checked: true, right: false, notes: [{ topic: 'am is are' }] });
  });

  it('VOICE: a newer check_answer without a verdict never drops the pending wrong verdict', { meta: { guards: ['R331.11'] } }, async () => {
    for (const args of [{ n: 1, answer: '为什么' }, { n: 1, answer: 'maybe b' }, { answer: 'a. am' }]) {
      const gate = defer<ChosenNotes>();
      const h = await openReading({ notes: () => gate.promise });
      h.f.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } }]);
      h.f.emit().toolCalls?.([{ callId: 'c2', name: 'check_answer', args }]);
      await waitResults(h.f.raw, 1);
      gate.resolve({ via: 'pick', notes: [beVerb] });
      await waitResults(h.f.raw, 2);
      const byId = Object.fromEntries(parseRaw(h.f.raw).map((r) => [r.callId, r.output]));
      expect(byId.c2).not.toHaveProperty('right');
      expect(byId.c1).toMatchObject({ checked: true, right: false, correct_answer: 'b. is' });
      await h.relay.onClose();
    }
  });

  it('VOICE: talk keeps the pending answer reveal when a newer record_attempt brings no verdict', { meta: { guards: ['R331.12'] } }, async () => {
    for (const answer of ['12', '为什么']) {
      const gate = defer<ChosenNotes>();
      const h = await openTalk(() => gate.promise);
      const record = (callId: string, said: string) => h.f.emit().toolCalls?.([{ callId, name: 'record_attempt', args: { source: 'practice', id: 1, answer: said } }]);
      h.f.emit().toolCalls?.([{ callId: 'p1', name: 'make_practice', args: { skill: '加法' } }]);
      await waitResults(h.f.raw, 1);
      record('r1', '11'); record('r2', '12');
      h.f.emit().userText?.(answer, true);
      record('r3', answer);
      await waitResults(h.f.raw, 2);
      gate.resolve({ via: 'pick', notes: [mathNote] });
      await waitResults(h.f.raw, 4);
      const byId = Object.fromEntries(parseRaw(h.f.raw).map((r) => [r.callId, r.output]));
      expect(byId.r3).not.toHaveProperty('right');
      expect(byId.r2).toMatchObject({ id: 1, right: false, tries: 2, correct_answer: '13' });
      await h.relay.onClose();
    }
  });

  it('VOICE: stop and tapping another question during pick make verdicts stale', { meta: { guards: ['R331.8'] } }, async () => {
    const stopped = await runReadingDuringPick(
      { callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } },
      (h) => { h.relay.onText(JSON.stringify({ type: 'interrupt' })); },
    );
    expect(stopped.output).toEqual({ stale: true, next: expect.stringMatching(/停一下|等她/) });
    const focused = await runReadingDuringPick(
      { callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } },
      (h) => { h.relay.onText(JSON.stringify({ type: 'focus', n: 2 })); },
    );
    expect(focused.output).toEqual({ stale: true, next: expect.stringMatching(/新/) });
  });

  it('VOICE: client say during pick makes note tool outputs stale', { meta: { guards: ['R331.9'] } }, async () => {
    const res = await runReadingDuringPick(
      { callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } },
      (h) => { h.relay.onText(JSON.stringify({ type: 'say', text: '准备好了吗？' })); },
    );
    expect(res.output).toEqual({ stale: true, next: expect.stringMatching(/新/) });
  });

  it('VOICE: after code answered her itself a dropped result tells the model to stay silent, else to answer her newest words', { meta: { guards: ['R331.17'] } }, async () => {
    const method = { callId: 'm1', name: 'get_method', args: { n: 1 } };
    const nextAfter = async (trigger: Parameters<typeof runReadingDuringPick>[1]) =>
      String((await runReadingDuringPick(method, trigger)).output.next);
    const handled = [
      await nextAfter((h) => { h.f.emit().userText?.('再读一遍', true); }),
      await nextAfter((h) => { h.relay.onText(JSON.stringify({ type: 'say', text: '准备好了吗？' })); }),
      await nextAfter((h) => { h.relay.onText(JSON.stringify({ type: 'focus', n: 2 })); }),
    ];
    handled.forEach((next) => { expect(next).toMatch(/什么都别说/); expect(next).not.toMatch(/回应最新/); });
    const asks = await Promise.all([[], ['interrupt'], ['say']].map((before) => nextAfter((h) => {
      before.forEach((type) => h.relay.onText(JSON.stringify({ type, text: '好' })));
      h.f.emit().userText?.('这题讲个故事吧', true);
    })));
    asks.forEach((next) => { expect(next).toMatch(/只回应最新的/); });
  });
});
