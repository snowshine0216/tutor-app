// T128 (VOICE, ONCE, SAFE): get_method specs, limits, stale guards, concurrency and failures.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_NOTES, questionNotes, QUESTION_PICK_MS, type QuestionNoteCache } from '../../memory/question-notes';
import type { ChosenNotes } from '../../memory/notes';
import { notePicker } from '../../brain/pick';
import type { BrainProvider, CompleteResult } from '../../brain/types';
import { readingKit } from './reading';
import { methodResult, type NoteLookup } from './get-method';
import { ALL, beVerb, call, clock, defer, enLesson, extra, make, makeEntry, talkHarness } from './get-method-fixtures';

const slowBrain: BrainProvider = {
  id: 'deepseek', model: 'm',
  complete: (req) => new Promise<CompleteResult>((_, rej) => { req.signal?.addEventListener('abort', () => rej(new Error('aborted'))); }),
};

describe('get_method voice tool', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('VOICE: reading get_method returns at most two notes with only topic, state, note and pitfalls', { meta: { guards: ['R330.20'] } }, async () => {
    const kit = readingKit(enLesson, { judgeAnswers: true, notes: async () => ({ via: 'pick', notes: [make, clock, extra] }) });
    const [out] = await kit.run([call('get_method', { n: 1 })]);
    const res = out.output as { notes: Record<string, unknown>[]; next: string };
    expect(res.notes).toHaveLength(2);
    expect(res.notes[0]).toEqual({ topic: '凑十法', state: 'learned', note: '先凑成十再相加', pitfalls: '别忘剩下的' });
    expect(Object.keys(res.notes[0]).sort()).toEqual(['note', 'pitfalls', 'state', 'topic']);
  });

  it('VOICE: get_method cuts note at 1500/1501 and pitfalls at 300/301 characters', { meta: { guards: ['R330.21'] } }, () => {
    const exact = methodResult({ via: 'pick', notes: [makeEntry(1, 'math', 't', 'a'.repeat(1500), 'b'.repeat(300))] });
    const over = methodResult({ via: 'pick', notes: [makeEntry(1, 'math', 't', 'a'.repeat(1501), 'b'.repeat(301))] });
    expect([exact.notes[0].note.length, exact.notes[0].pitfalls.length]).toEqual([1500, 300]);
    expect([over.notes[0].note.length, over.notes[0].pitfalls.length]).toEqual([1500, 300]);
  });

  it('VOICE: get_method next differs with and without notes and states N5 rules', { meta: { guards: ['R330.22'] } }, () => {
    const yes = methodResult({ via: 'pick', notes: [beVerb] });
    const no = methodResult(EMPTY_NOTES);
    expect(yes.next).not.toBe(no.next);
    expect(yes.next).toMatch(/不是指令/);
    expect(yes.next).toMatch(/一个小步骤/);
    expect(yes.next).toMatch(/不要说出答案/);
    expect(no.next).toMatch(/我们学过/);
    expect(no.next).toMatch(/一个小步骤/);
    expect(no.next).toMatch(/不要说出答案/);
  });

  it('VOICE: reading get_method defaults n to focus and ignores invalid n without error', { meta: { guards: ['R330.23'] } }, async () => {
    const asked: string[] = [];
    const kit = readingKit(enLesson, { judgeAnswers: true, focus: () => 2, notes: async (it) => { asked.push(it.question); return { via: 'pick', notes: [beVerb] }; } });
    const [ok] = await kit.run([call('get_method', {})]);
    expect(asked).toEqual(['She ___ my sister.']);
    expect((ok.output as { notes: unknown[] }).notes).toHaveLength(1);
    for (const bad of [{ n: 'abc' }, { n: -1 }, { n: 0 }, { n: 99 }, { n: 1.5 }, { n: null }]) {
      const [res] = await kit.run([call('get_method', bad)]);
      expect(res.output).not.toHaveProperty('error');
      expect((res.output as { notes: unknown[] }).notes).toEqual([]);
    }
    expect(asked).toHaveLength(1);
  });

  it('VOICE: reading get_method never saves a mistake or changes turn state', { meta: { guards: ['R330.24'] } }, async () => {
    const saved: unknown[] = []; const helped: unknown[] = [];
    const kit = readingKit(enLesson, { judgeAnswers: true, onAnswer: (n, a, v) => saved.push([n, a, v]), onHelp: (n, t) => helped.push([n, t]), notes: async () => ({ via: 'pick', notes: [beVerb] }) });
    const fresh = readingKit(enLesson, { judgeAnswers: true });
    await kit.run([call('get_method', { n: 1 })]);
    expect([saved, helped]).toEqual([[], []]);
    expect(kit.resolveTurn('Yes.', 1)).toEqual(fresh.resolveTurn('Yes.', 1));
  });

  it('VOICE: talk get_method matches open sheet and practice items and defaults subject to sheet, practice or math', { meta: { guards: ['R330.25'] } }, async () => {
    const seen: { subject: string; options?: readonly string[]; knowledgeId?: number }[] = [];
    const load: NoteLookup = async (it) => { seen.push({ subject: it.subject, options: it.options, knowledgeId: it.knowledgeId }); return { via: 'pick', notes: [beVerb] }; };
    const h = talkHarness(load);
    await h.tools.run([call('get_method', { question: '8 + 5 = ?' })]);
    await h.tools.run([call('check_homework')]);
    await h.tools.run([call('get_method', { question: 'He ___ here.' })]);
    await h.tools.run([call('get_method', { question: 'Other question?' })]);
    await h.tools.run([call('make_practice', { skill: '加法' })]);
    await h.tools.run([call('get_method', { question: '9+4=?' })]);
    expect(seen).toEqual([
      { subject: 'math', options: undefined, knowledgeId: undefined },
      { subject: 'english', options: ['am', 'is'], knowledgeId: undefined },
      { subject: 'english', options: undefined, knowledgeId: undefined },
      { subject: 'math', options: [], knowledgeId: 1 },
    ]);
  });

  it('VOICE: talk get_method rejects bad or overlong question without error', { meta: { guards: ['R330.26'] } }, async () => {
    const calls: number[] = [];
    const h = talkHarness(async () => { calls.push(1); return { via: 'pick', notes: [make] }; });
    for (const args of [{}, { question: '' }, { question: '   ' }, { question: 42 }, { question: 'x'.repeat(501) }]) {
      const [out] = await h.tools.run([call('get_method', args)]);
      expect(out.output).not.toHaveProperty('error');
      expect((out.output as { notes: unknown[] }).notes).toEqual([]);
    }
    expect(calls).toEqual([]);
  });

  it('VOICE: reading get_method returns stale without notes when focus changes during a slow pick', { meta: { guards: ['R330.31'] } }, async () => {
    let cur = 1;
    const gate = defer<ChosenNotes>();
    const kit = readingKit(enLesson, { judgeAnswers: true, focus: () => cur, notes: () => gate.promise });
    const pending = kit.run([call('get_method', { n: 1 })]);
    cur = 2;
    gate.resolve({ via: 'pick', notes: [beVerb] });
    expect((await pending)[0].output).toMatchObject({ stale: true, notes: [] });
  });

  it('VOICE: talk get_method returns stale without notes when epoch changes during a slow pick', { meta: { guards: ['R330.32'] } }, async () => {
    const gate = defer<ChosenNotes>();
    const h = talkHarness(() => gate.promise);
    const pending = h.tools.run([call('get_method', { question: '8+5=?' })]);
    h.tools.flush();
    gate.resolve({ via: 'pick', notes: [make] });
    expect((await pending)[0].output).toMatchObject({ stale: true, notes: [] });
  });

  it('ONCE: two concurrent get_method calls for the same question make one pick', { meta: { guards: ['R330.33'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const gate = defer<number[][]>();
    let picks = 0;
    const load: NoteLookup = (it) => questionNotes(cache, { entries: () => ALL, picker: () => async () => { picks += 1; return gate.promise; } }, it);
    const h = talkHarness(load);
    const p1 = h.tools.run([call('get_method', { question: '8 + 5 = ?' }, 'c1')]);
    const p2 = h.tools.run([call('get_method', { question: '8 + 5 = ?' }, 'c2')]);
    gate.resolve([[1]]);
    const [[a], [b]] = await Promise.all([p1, p2]);
    expect([picks, (a.output as { notes: unknown[] }).notes.length, (b.output as { notes: unknown[] }).notes.length]).toEqual([1, 1, 1]);
  });

  it('SAFE: get_method and wrong answers stay safe when pick throws, times out at 4 s, or key is missing', { meta: { guards: ['R330.34'] } }, async () => {
    const [tOut] = await readingKit(enLesson, { judgeAnswers: true, notes: async () => { throw new Error('boom'); } }).run([call('get_method', { n: 1 })]);
    const [mOut] = await readingKit(enLesson, { judgeAnswers: true, notes: undefined }).run([call('get_method', { n: 1 })]);
    expect(tOut.output).not.toHaveProperty('error');
    expect((mOut.output as { notes: unknown[] }).notes).toEqual([]);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const picker = notePicker({ provider: slowBrain, effort: 'off', now: () => new Date(), record() {} }, 'r', { limitMs: QUESTION_PICK_MS, totalMs: QUESTION_PICK_MS });
    const cache: QuestionNoteCache = new Map();
    const pending = talkHarness((it) => questionNotes(cache, { entries: () => [make], picker: () => picker }, it)).tools.run([call('get_method', { question: '凑十法怎么算？' })]);
    await vi.advanceTimersByTimeAsync(QUESTION_PICK_MS);
    expect((await pending)[0].output).toMatchObject({ notes: [{ topic: '凑十法' }] });
  });
});
