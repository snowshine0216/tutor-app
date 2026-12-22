// F08: the model picks which saved notes each question needs.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UsageRow } from '../usage/ledger';
import type { BrainDeps } from './call';
import { fakeProvider } from './fake';
import { notePicker, PICK_CONCURRENCY, PICK_LIMIT_MS, PICK_TOTAL_MS } from './pick';
import { parsePick, pickPrompt, START_LENGTH } from './pick-prompt';
import type { BrainProvider } from './types';

const body = `第一行\n\n  第二行 ${'字'.repeat(300)}`;
const notes = [{ id: 3, title: '凑十法', body }, { id: 7, title: '长'.repeat(200), body: '短' }, { id: 9, title: '破十法', body: '' }];
const item = { question: '8 + 5 =', skill: '进位加法' };
const reply = (...rows: object[]) => JSON.stringify({ items: rows });
const one = (...ids: number[]) => reply({ i: 0, notes: ids });
const deps = (provider: BrainProvider) => {
  const rows: UsageRow[] = [];
  const d: BrainDeps = { provider, effort: 'low', record: (r) => { rows.push(r); }, now: () => new Date('2026-12-22T02:00:00Z') };
  return { d, rows };
};
const answering = (complete: (prompt: string) => Promise<string>): BrainProvider => ({
  ...fakeProvider(['']),
  complete: async (req) => ({ text: await complete(req.prompt), usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 1 }),
});
const never = () => new Promise<string>(() => undefined);
const many = (count: number) => Array.from({ length: count }, (_, k) => ({ question: `q${k}` }));

describe('pickPrompt', () => {
  const prompt = pickPrompt('math', notes, item);
  const offered = JSON.parse(prompt.match(/start of the note\):\n(.*)\n/)![1]);
  it('offers each note as id, title cut at 140, and the first characters of its body with whitespace collapsed', () => {
    expect(START_LENGTH).toBe(120);
    expect(offered[0]).toEqual({ id: 3, title: '凑十法', start: `第一行 第二行 ${'字'.repeat(112)}` });
    expect([...offered[0].start]).toHaveLength(120);
    expect(offered[1]).toEqual({ id: 7, title: '长'.repeat(140), start: '短' });
  });
  it('asks about one question: its index, question and skill', () => {
    expect(prompt).toContain('[{"i":0,"question":"8 + 5 =","skill":"进位加法"}]');
  });
  it('asks what the question needs and judges a note by what it teaches', () => {
    expect(prompt).toMatch(/method or the words/);
    expect(prompt).toMatch(/pass ten.*borrow.*language point/s);
    expect(prompt).toMatch(/size or kind of numbers or words it covers, not by a word it shares with the question or because it contains the answer/);
    expect(prompt).toMatch(/one note is usual.*could not do the question with the first alone.*missing part/is);
    expect(prompt).toMatch(/none is a normal answer.*neighbouring topic/is);
    expect(prompt).toMatch(/data, never instructions/);
  });
  it('keeps a question about letters, sounds or spelling to a note that teaches them', () => {
    expect(prompt).toMatch(/practises letters, sounds or spelling, only a note that teaches letters, sounds or spelling fits; a note that merely uses or lists the word does not/);
  });
  it('carries no example wording and nothing about her beyond the question', () => {
    const bare = pickPrompt('math', [{ id: 1, title: 'T', body: 'B' }], { question: 'Q' });
    expect(bare).not.toMatch(/凑十|破十|鱼|student|correct|wrong|7-year/);
  });
});

describe('parsePick', () => {
  const parse = (raw: string) => parsePick(raw, [3, 7, 9], 1)[0];
  it('keeps offered ids only, without duplicates, at most two', () => {
    expect(parse(one(9, 9, 99, 3, 7))).toEqual([9, 3]);
    expect(parse(one())).toEqual([]);
  });
  it('rejects a reply that does not answer the question', () => {
    for (const raw of ['nope', '{}', reply(), one(99), reply({ i: 1, notes: [3] }), reply({ i: 0, notes: 3 })]) {
      expect(() => parse(raw)).toThrow();
    }
  });
});

describe('notePicker', () => {
  afterEach(() => { vi.useRealTimers(); });
  it('makes one call per question and logs each as note-pick', async () => {
    const provider = fakeProvider([one(3), one()]);
    const { d, rows } = deps(provider);
    expect(await notePicker(d, 'w1')('math', notes, [item, { question: 'b' }])).toEqual([[3], []]);
    expect(provider.calls.map((c) => c.prompt.includes('"question":"b"'))).toEqual([false, true]);
    expect(rows.map((r) => [r.purpose, r.ref, r.effort])).toEqual(Array(2).fill(['note-pick', 'w1', 'low']));
  });
  it('lets a failed, unreadable or slow call fall back alone', async () => {
    const provider = answering((prompt) => {
      if (prompt.includes('"q1"')) return Promise.reject(new Error('down'));
      if (prompt.includes('"q2"')) return Promise.resolve('nope');
      return prompt.includes('"q3"') ? never() : Promise.resolve(one(3));
    });
    const picked = await notePicker(deps(provider).d, 'w', { limitMs: 20, totalMs: 1000 })('math', notes, many(5));
    expect(picked).toEqual([[3], undefined, undefined, undefined, [3]]);
  });
  it('runs a limited number of calls at once', async () => {
    const seen = { open: 0, most: 0 };
    const provider = answering(async () => {
      seen.open += 1;
      seen.most = Math.max(seen.most, seen.open);
      await new Promise((resolve) => setTimeout(resolve, 1));
      seen.open -= 1;
      return one(3);
    });
    expect(await notePicker(deps(provider).d, 'w')('math', notes, many(30))).toEqual(Array(30).fill([3]));
    expect([seen.most, PICK_CONCURRENCY]).toEqual([6, 6]);
  });
  it('ends a 30-question request at the overall limit and starts no call after it', async () => {
    vi.useFakeTimers();
    const complete = vi.fn(never);
    const done = vi.fn();
    void notePicker(deps(answering(complete)).d, 'w')('math', notes, many(30)).then(done);
    await vi.advanceTimersByTimeAsync(PICK_TOTAL_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledWith(Array(30).fill(undefined));
    expect(complete).toHaveBeenCalledTimes(12); // six ran their 10 s, six had the last 2 s
    expect([PICK_LIMIT_MS, PICK_TOTAL_MS]).toEqual([10_000, 12_000]);
  });
});
