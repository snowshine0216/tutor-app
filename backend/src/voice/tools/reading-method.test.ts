// T128 part 4 (VOICE): late focus/turn invalidation and returned n for 拍照读题 notes.
import { describe, expect, it } from 'vitest';
import type { ChosenNotes } from '../../memory/notes';
import { readingKit } from './reading';
import { beVerb, call, defer, enLesson } from './get-method-fixtures';

const focusLesson = {
  ...enLesson,
  questions: [
    ...enLesson.questions,
    { n: 3, label: '3', kind: 'choose' as const, sentence: 'They ___ happy.', meaning: '选动词', prompt: '选哪个？', keywords: [], options: ['a. is', 'b. are'], answer: 'b. are', check: { kind: 'none' as const }, answerSpec: { kind: 'choice' as const, answer: 'b. are', options: ['a. is', 'b. are'] } },
  ],
};

const runWrong = async (trigger: (kit: ReturnType<typeof readingKit>) => void, focus?: () => number | undefined) => {
  const gate = defer<ChosenNotes>();
  const kit = readingKit(focusLesson, { focus, notes: () => gate.promise });
  const pending = kit.run([call('check_answer', { n: 1, answer: 'a. am' })]);
  trigger(kit);
  gate.resolve({ via: 'pick', notes: [beVerb] });
  return (await pending)[0].output as Record<string, unknown>;
};

const runMethod = async (trigger: (kit: ReturnType<typeof readingKit>) => void, focus?: () => number | undefined) => {
  const gate = defer<ChosenNotes>();
  const kit = readingKit(focusLesson, { focus, notes: () => gate.promise });
  const pending = kit.run([call('get_method', { n: 1 })]);
  trigger(kit);
  gate.resolve({ via: 'pick', notes: [beVerb] });
  return (await pending)[0].output as Record<string, unknown>;
};

describe('reading method and wrong-answer staleness (part 4)', () => {
  it('VOICE: withReadingWrongNotes returns check_answer stale result when focus changes during pick', { meta: { guards: ['R330.61'] } }, async () => {
    let cur = 1;
    const staleByFocus = await runWrong(() => { cur = 2; }, () => cur);
    const directKit = readingKit(focusLesson, { focus: () => 2 });
    const [directStale] = await directKit.run([call('check_answer', { n: 1, answer: 'a. am' })]);
    expect(staleByFocus).toEqual(directStale.output);
    expect(staleByFocus).not.toHaveProperty('right');
    expect(staleByFocus).not.toHaveProperty('correct_answer');
    expect(staleByFocus).not.toHaveProperty('her_answer');
    expect(staleByFocus).not.toHaveProperty('notes');
  });

  it('VOICE: reading get_method returns superseded stale result after reply, advance or setFocus during pick', { meta: { guards: ['R330.62'] } }, async () => {
    const afterReply = await runMethod((kit) => { expect(kit.resolveTurn('再读一遍', 1).kind).toBe('reply'); });
    const afterAdvance = await runMethod((kit) => { expect(kit.resolveTurn('下一题', 1).kind).toBe('advance'); });
    const afterFocus = await runMethod((kit) => { kit.setFocus(2); });
    for (const res of [afterReply, afterAdvance, afterFocus]) {
      expect(res).toMatchObject({ stale: true, notes: [] });
      expect(String(res.next)).toMatch(/不用回应/);
    }
  });

  it('VOICE: reading wrong-answer notes return superseded stale result after reply, advance or setFocus during pick', { meta: { guards: ['R330.63'] } }, async () => {
    const afterReply = await runWrong((kit) => { expect(kit.resolveTurn('再读一遍', 1).kind).toBe('reply'); });
    const afterAdvance = await runWrong((kit) => { expect(kit.resolveTurn('跳过', 1).kind).toBe('advance'); });
    const afterFocus = await runWrong((kit) => { kit.setFocus(2); });
    for (const res of [afterReply, afterAdvance, afterFocus]) {
      expect(res).toMatchObject({ checked: false, stale: true });
      expect(res).not.toHaveProperty('right');
      expect(res).not.toHaveProperty('correct_answer');
      expect(res).not.toHaveProperty('notes');
      expect(String(res.next)).toMatch(/不用回应/);
    }
  });

  it('VOICE: reading get_method and wrong-answer notes stay valid after continue or ignore turns', { meta: { guards: ['R330.64'] } }, async () => {
    const methodAfterContinue = await runMethod((kit) => { expect(kit.resolveTurn('', 1).kind).toBe('continue'); });
    expect(methodAfterContinue).not.toHaveProperty('stale');
    expect((methodAfterContinue.notes as unknown[]).length).toBe(1);
    const gate = defer<ChosenNotes>();
    const kit = readingKit(focusLesson, { notes: () => gate.promise });
    expect(kit.resolveTurn('跳过', 1).kind).toBe('advance');
    const pending = kit.run([call('check_answer', { n: 2, answer: 'a. am' })]);
    expect(kit.resolveTurn('跳过', 2).kind).toBe('ignore');
    gate.resolve({ via: 'pick', notes: [beVerb] });
    const wrongAfterIgnore = (await pending)[0].output as Record<string, unknown>;
    expect(wrongAfterIgnore).toMatchObject({ checked: true, right: false, notes: [{ topic: 'am is are' }] });
    expect(wrongAfterIgnore).not.toHaveProperty('stale');
  });

  it('VOICE: reading get_method returns n of the question the notes belong to', { meta: { guards: ['R330.71'] } }, async () => {
    const kit = readingKit(focusLesson, { focus: () => 2, notes: async () => ({ via: 'pick', notes: [beVerb] }) });
    const [byArg] = await kit.run([call('get_method', { n: 3 })]);
    const [byFocus] = await kit.run([call('get_method', {})]);
    expect(byArg.output).toMatchObject({ n: 3 });
    expect(byFocus.output).toMatchObject({ n: 2 });
  });
});
