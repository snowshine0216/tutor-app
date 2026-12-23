// F08: the model picks which saved notes each question needs.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UsageRow } from '../usage/ledger';
import type { BrainDeps } from './call';
import { fakeProvider } from './fake';
import { notePicker, PICK_CONCURRENCY, PICK_LIMIT_MS, PICK_TOTAL_MS } from './pick';
import { parsePick, pickPrompt, START_LENGTH } from './pick-prompt';
import type { BrainProvider, CompleteRequest, CompleteResult as Reply } from './types';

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
const usage = { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 };
type Seen = { open: number; most: number; starts: number[]; asked: CompleteRequest[] };
type Behaviour = { ms?: number; aborts: boolean };
/** One reply: after `ms`, or never; `aborts` says whether it gives up when told to, as the SDK does. */
const held = (seen: Seen, text: string, { ms, aborts }: Behaviour, signal?: AbortSignal) => new Promise<Reply>((resolve, reject) => {
  const end = (settle: () => void) => { seen.open -= 1; settle(); };
  const timer = ms === undefined ? undefined : setTimeout(() => end(() => resolve({ text, usage, latencyMs: ms })), ms);
  const stop = () => { clearTimeout(timer); end(() => reject(new Error('Request was aborted.'))); };
  if (aborts) signal?.addEventListener('abort', stop);
});
/** A provider that counts what is open. */
const counting = (text: string, behaviour: Behaviour) => {
  const seen: Seen = { open: 0, most: 0, starts: [], asked: [] };
  const t0 = Date.now();
  const complete: BrainProvider['complete'] = (req) => {
    seen.asked.push(req);
    seen.starts.push(Date.now() - t0);
    seen.most = Math.max(seen.most, seen.open += 1);
    return held(seen, text, behaviour, req.signal);
  };
  return { seen, provider: { ...fakeProvider(['']), complete } satisfies BrainProvider };
};
/** Runs one picker over `count` questions on fake time, then lets `later` pass after it has returned. */
const timed = async (provider: BrainProvider, count: number, later = 30_000) => {
  const { d, rows } = deps(provider);
  const done = vi.fn();
  void notePicker(d, 'w')('math', notes, many(count)).then(done);
  await vi.advanceTimersByTimeAsync(PICK_TOTAL_MS);
  expect(done).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(later);
  return { rows, picks: done.mock.calls[0][0] as unknown[] };
};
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
  it('keeps a question about letters, sounds or spelling to a note that teaches them', { meta: { guards: ['R239.1'] } }, () => {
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
  it('reads only whole numbers and strings of digits as ids, so a malformed-only list falls back', { meta: { guards: ['R248.1'] } }, () => {
    const ids = (notes: string) => parsePick(`{"items":[{"i":0,"notes":${notes}}]}`, [0, 1, 2], 1)[0];
    for (const bad of ['[true]', '[false]', '[null]', '[[1]]', '[[]]', '[{"id":1}]', '[""]', '[" 1"]', '["1e0"]', '["0x1"]', '[1.5]']) {
      expect(() => ids(bad), bad).toThrow();
    }
    expect([ids('["1"]'), ids('[1.0]'), ids('["02",true]')]).toEqual([[1], [1], [2]]);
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
  it('lets a failed, unreadable or slow call fall back alone', { meta: { guards: ['R238.2'] } }, async () => {
    const provider = answering((prompt) => {
      if (prompt.includes('"q1"')) return Promise.reject(new Error('down'));
      if (prompt.includes('"q2"')) return Promise.resolve('nope');
      return Promise.resolve(one(3));
    });
    const slow = counting('', { aborts: true }).provider; // q3 hangs until it is aborted
    const both: BrainProvider = { ...provider, complete: (req) => (req.prompt.includes('"q3"') ? slow : provider).complete(req) };
    const picked = await notePicker(deps(both).d, 'w', { limitMs: 20, totalMs: 1000 })('math', notes, many(5));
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
  it('ends a 30-question request at the overall limit and starts no call after it', { meta: { guards: ['R238.3'] } }, async () => {
    vi.useFakeTimers();
    const { seen, provider } = counting('', { aborts: true });
    const done = vi.fn();
    void notePicker(deps(provider).d, 'w')('math', notes, many(30)).then(done);
    await vi.advanceTimersByTimeAsync(PICK_TOTAL_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledWith(Array(30).fill(undefined));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen.asked).toHaveLength(12); // six ran their 10 s, six had the last 2 s
    expect([PICK_LIMIT_MS, PICK_TOTAL_MS]).toEqual([10_000, 12_000]);
  });
  it('asks once for a question, also when the reply cannot be read', { meta: { guards: ['R243.1'] } }, async () => {
    const provider = fakeProvider(['nope']);
    const { d, rows } = deps(provider);
    expect(await notePicker(d, 'w')('math', notes, many(30))).toEqual(Array(30).fill(undefined));
    expect([provider.calls.length, rows.length]).toEqual([30, 30]);
  });
  it('never has more than six calls open, whether or not a hung call gives up when aborted', { meta: { guards: ['R243.2'] } }, async () => {
    vi.useFakeTimers();
    for (const aborts of [true, false]) {
      const { seen, provider } = counting('', { aborts });
      await timed(provider, 30);
      expect(seen.most).toBe(6);
      expect(seen.asked).toHaveLength(aborts ? 12 : 6); // a call that will not end keeps its place
    }
  });
  it('starts no call after the request has returned, and uses no late reply', { meta: { guards: ['R243.3'] } }, async () => {
    vi.useFakeTimers();
    // A provider that ignores the abort: its places free up only when it ends, at 11 s still inside the total.
    for (const [text, ms, calls] of [['nope', 12_500, 6], ['nope', 11_000, 12], [one(3), 11_000, 12]] as const) {
      const { seen, provider } = counting(text, { ms, aborts: false });
      const { picks } = await timed(provider, 30);
      expect([seen.asked.length, seen.most]).toEqual([calls, 6]);
      expect(Math.max(...seen.starts)).toBeLessThan(PICK_TOTAL_MS);
      expect(picks).toEqual(Array(30).fill(undefined));
    }
  });
  it('aborts a slow call, asks the client for no retry and records a failed note-pick row', { meta: { guards: ['R243.4'] } }, async () => {
    vi.useFakeTimers();
    const { seen, provider } = counting('', { aborts: true });
    const { rows } = await timed(provider, 1);
    expect(seen.asked.map((r) => [r.maxRetries, r.signal?.aborted])).toEqual([[0, true]]);
    expect(rows.map((r) => [r.purpose, r.ok, r.error, r.cost])).toEqual([['note-pick', false, 'Request was aborted.', 0]]);
  });
});
