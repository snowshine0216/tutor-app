// T128 (N1, N3, N4, N6): per-question note picking, remembering and safe fallback.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '@tutor/shared';
import { notePicker, type Picker } from '../brain/pick';
import type { BrainProvider, CompleteResult } from '../brain/types';
import { fakeProvider } from '../brain/fake';
import { EMPTY_NOTES, QUESTION_PICK_MS, questionNotes, type QuestionItem, type QuestionNoteCache } from './question-notes';

const note = (id: number, topic: string, subject: Entry['subject'] = 'math', body = `${topic}的备注`): Entry =>
  ({ id, subject, topic, note: body, pitfalls: '容易漏掉', state: 'learned', learnedOn: '2026-12-01', updated: id });
const entries = [note(1, '凑十法'), note(2, '破十法'), note(3, 'be 动词', 'english')];
const q1: QuestionItem = { key: '1', subject: 'math', question: '8 + 5 =' };
const q2: QuestionItem = { key: '2', subject: 'math', question: '14 - 8 =' };
const ok = (...ids: number[]) => JSON.stringify({ items: [{ i: 0, notes: ids }] });
const neverEnding = (): BrainProvider => ({
  ...fakeProvider(['']),
  complete: (req) => new Promise<CompleteResult>((_, reject) => {
    req.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.')));
  }),
});

describe('questionNotes', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('ONCE: picks a question once per lesson cache and reuses its chosen notes', { meta: { guards: ['R330.1'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const pick = vi.fn<Picker>(async () => [[1]]);
    const sources = { entries: () => entries, picker: () => pick };
    const first = await questionNotes(cache, sources, q1);
    const second = await questionNotes(cache, sources, q1);
    expect([first, second, pick.mock.calls.length]).toEqual([
      { via: 'pick', notes: [entries[0]] },
      { via: 'pick', notes: [entries[0]] },
      1,
    ]);
  });

  it('ONCE: concurrent calls for the same question share one pick call', { meta: { guards: ['R330.2'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const pick = vi.fn<Picker>(async () => {
      await Promise.resolve();
      return [[2]];
    });
    const sources = { entries: () => entries, picker: () => pick };
    const [a, b] = await Promise.all([questionNotes(cache, sources, q2), questionNotes(cache, sources, q2)]);
    expect([a, b, pick.mock.calls.length]).toEqual([
      { via: 'pick', notes: [entries[1]] },
      { via: 'pick', notes: [entries[1]] },
      1,
    ]);
  });

  it('ONCE: a failed pick is not remembered, so a later call retries and succeeds', { meta: { guards: ['R330.3'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const pick = vi.fn<Picker>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([[1]]);
    const sources = { entries: () => entries, picker: () => pick };
    expect(await questionNotes(cache, sources, q1)).toEqual(EMPTY_NOTES);
    expect(await questionNotes(cache, sources, q1)).toEqual({ via: 'pick', notes: [entries[0]] });
    expect(await questionNotes(cache, sources, q1)).toEqual({ via: 'pick', notes: [entries[0]] });
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it('ONCE: a timeout fallback is not remembered, so a later call retries and succeeds', { meta: { guards: ['R330.4'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const pick = vi.fn<Picker>()
      .mockResolvedValueOnce([undefined])
      .mockResolvedValueOnce([[1]]);
    const sources = { entries: () => entries, picker: () => pick };
    expect(await questionNotes(cache, sources, q1)).toEqual({ via: 'search', notes: [entries[0]] });
    expect(await questionNotes(cache, sources, q1)).toEqual({ via: 'pick', notes: [entries[0]] });
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it('ONCE: keeps different questions on the same lesson separate', { meta: { guards: ['R330.5'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const pick = vi.fn<Picker>()
      .mockResolvedValueOnce([[1]])
      .mockResolvedValueOnce([[2]]);
    const sources = { entries: () => entries, picker: () => pick };
    expect((await questionNotes(cache, sources, q1)).notes).toEqual([entries[0]]);
    expect((await questionNotes(cache, sources, q2)).notes).toEqual([entries[1]]);
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it('ONCE: returns a matching knowledgeId link without calling the picker or needing a key', { meta: { guards: ['R330.6'] } }, async () => {
    const cache: QuestionNoteCache = new Map();
    const picker = vi.fn(() => undefined);
    const chosen = await questionNotes(cache, { entries: () => entries, picker }, { ...q1, knowledgeId: 2 });
    expect(chosen).toEqual({ via: 'link', notes: [entries[1]] });
    expect(picker).not.toHaveBeenCalled();
  });

  it('SAFE: a pick slower than 4 s falls back to keyword search at 4 s', { meta: { guards: ['R330.7'] } }, async () => {
    vi.useFakeTimers();
    const deps = { provider: neverEnding(), effort: 'low' as const, record: () => {}, now: () => new Date(0) };
    const pick = notePicker(deps, 'l1', { limitMs: QUESTION_PICK_MS, totalMs: QUESTION_PICK_MS });
    const done = vi.fn();
    void questionNotes(new Map(), { entries: () => entries, picker: () => pick }, q1).then(done);
    await vi.advanceTimersByTimeAsync(QUESTION_PICK_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(QUESTION_PICK_MS).toBe(4_000);
    expect(done).toHaveBeenCalledWith({ via: 'search', notes: [entries[0]] });
  });

  it('SAFE: a pick that throws returns no notes without failing', { meta: { guards: ['R330.8'] } }, async () => {
    const pick = vi.fn<Picker>(async () => { throw new Error('network down'); });
    expect(await questionNotes(new Map(), { entries: () => entries, picker: () => pick }, q1)).toEqual(EMPTY_NOTES);
  });

  it('SAFE: a missing practice key returns no notes without failing or falling back to search', { meta: { guards: ['R330.9'] } }, async () => {
    expect(await questionNotes(new Map(), { entries: () => entries, picker: () => undefined }, q1)).toEqual(EMPTY_NOTES);
  });

  it('SAFE: remembers whole notes so text prompts are never truncated', { meta: { guards: ['R330.10'] } }, async () => {
    const long = note(1, '凑十法', 'math', '甲'.repeat(2_000));
    const provider = fakeProvider([ok(1)]);
    const deps = { provider, effort: 'low' as const, record: () => {}, now: () => new Date(0) };
    const pick = notePicker(deps, 'l1', { limitMs: QUESTION_PICK_MS, totalMs: QUESTION_PICK_MS });
    const chosen = await questionNotes(new Map(), { entries: () => [long], picker: () => pick }, q1);
    expect(chosen.notes[0].note).toHaveLength(2_000);
  });
});
