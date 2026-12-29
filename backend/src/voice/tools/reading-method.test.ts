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
  const kit = readingKit(focusLesson, { judgeAnswers: true, focus, notes: () => gate.promise });
  const pending = kit.run([call('check_answer', { n: 1, answer: 'a. am' })]);
  trigger(kit);
  gate.resolve({ via: 'pick', notes: [beVerb] });
  return (await pending)[0].output as Record<string, unknown>;
};

const runMethod = async (trigger: (kit: ReturnType<typeof readingKit>) => void, focus?: () => number | undefined) => {
  const gate = defer<ChosenNotes>();
  const kit = readingKit(focusLesson, { judgeAnswers: true, focus, notes: () => gate.promise });
  const pending = kit.run([call('get_method', { n: 1 })]);
  trigger(kit);
  gate.resolve({ via: 'pick', notes: [beVerb] });
  return (await pending)[0].output as Record<string, unknown>;
};

describe('reading method and wrong-answer staleness (part 4)', () => {
  it('VOICE: withReadingWrongNotes returns check_answer stale result when focus changes during pick', { meta: { guards: ['R330.61'] } }, async () => {
    let cur = 1;
    const staleByFocus = await runWrong(() => { cur = 2; }, () => cur);
    const directKit = readingKit(focusLesson, { judgeAnswers: true, focus: () => 2 });
    const [directStale] = await directKit.run([call('check_answer', { n: 1, answer: 'a. am' })]);
    expect(staleByFocus).toEqual(directStale.output);
    expect(staleByFocus).not.toHaveProperty('right');
    expect(staleByFocus).not.toHaveProperty('correct_answer');
    expect(staleByFocus).not.toHaveProperty('her_answer');
    expect(staleByFocus).not.toHaveProperty('notes');
  });

  it('VOICE: reading get_method returns n of the question the notes belong to', { meta: { guards: ['R330.71'] } }, async () => {
    const kit = readingKit(focusLesson, { judgeAnswers: true, focus: () => 2, notes: async () => ({ via: 'pick', notes: [beVerb] }) });
    const [byArg] = await kit.run([call('get_method', { n: 3 })]);
    const [byFocus] = await kit.run([call('get_method', {})]);
    expect(byArg.output).toMatchObject({ n: 3 });
    expect(byFocus.output).toMatchObject({ n: 2 });
  });

  it('VOICE: check_answer fetches no notes when next_question is in the same batch', { meta: { guards: ['R330.86'] } }, async () => {
    let picks = 0;
    const kit = readingKit(focusLesson, { judgeAnswers: true,
      autoNext: true,
      focus: () => 1,
      notes: async () => { picks += 1; return { via: 'pick', notes: [beVerb] }; },
    });
    const out = await kit.run([
      call('check_answer', { n: 1, answer: 'a. am' }, 'c1'),
      call('next_question', {}, 'n1'),
    ]);
    expect(picks).toBe(0);
    expect(out[0].output).not.toHaveProperty('notes');
  });

  it('VOICE: a batch with next_question keeps its order: the move waits for the call before it', { meta: { guards: ['R331.20'] } }, async () => {
    const started = defer<never>();
    const moves: number[] = [];
    const kit = readingKit(focusLesson, { judgeAnswers: true, autoNext: true, focus: () => 1, video: () => started.promise, onAdvance: (n) => { moves.push(n); } });
    await kit.run([call('check_answer', { n: 1, answer: 'b. is' })]);
    const pending = kit.run([call('make_video', { topic: 'is' }, 'v1'), call('next_question', {}, 'n1')]);
    await new Promise((r) => setTimeout(r, 5));
    expect(moves).toEqual([]);
    started.resolve({ taskId: 't1', status: 'queued' } as never);
    expect((await pending).map((o) => o.callId)).toEqual(['v1', 'n1']);
    expect(moves).toEqual([2]);
  });

  it('VOICE: get_method fetches no notes when next_question is in the same batch', { meta: { guards: ['R331.10'] } }, async () => {
    let picks = 0;
    const kit = readingKit(focusLesson, { judgeAnswers: true,
      autoNext: true,
      focus: () => 1,
      notes: async () => { picks += 1; return { via: 'pick', notes: [beVerb] }; },
    });
    const out = await kit.run([
      call('get_method', { n: 1 }, 'm1'),
      call('next_question', {}, 'n1'),
    ]);
    expect(picks).toBe(0);
    expect(out[0].output).toMatchObject({ notes: [] });
  });
});
