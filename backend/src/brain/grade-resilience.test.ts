import { expect, it, vi } from 'vitest';
import { needsConfirm, voiceSheetOf } from '@tutor/shared';
import { fakeProvider } from './fake';
import { gradePhoto } from './grade';
import { parseGradeValue } from './parse';

const item = { n: 19, question: '6 + 7 =', student_answer: '12', read_confidence: 0.2, correct_answer: '12', is_correct: true, check: { kind: 'arith', expr: '6+7' } };
const raw = (items: object[], skipped: string[] = []) => JSON.stringify({ subject: 'math', title: '口算', items, skipped });
const input = () => ({
  image: { mime: 'image/png', base64: 'photo' }, subject: 'auto' as const,
  cache: { get: vi.fn(() => null), put: vi.fn(), stats: () => ({ entries: 0, hits: 0, bytes: 0 }), clear: () => 0 },
});
const deps = (provider: ReturnType<typeof fakeProvider>) => ({ provider, effort: 'low' as const, record: () => {}, now: () => new Date() });

it('keeps checked, confirmable grade items and sends skipped labels to the voice sheet without caching', { meta: { guards: ['R346.1'] } }, async () => {
  const provider = fakeProvider([raw([item, { ...item, n: 20, part: '算式', question: '  ' }])]);
  const photo = input();
  const result = await gradePhoto(deps(provider), photo);
  expect(result.items).toHaveLength(1);
  expect(result.items[0]).toMatchObject({ correct_answer: '13', is_correct: false });
  expect(needsConfirm(result.items[0])).toBe(true);
  expect(voiceSheetOf(result).skipped).toEqual(['第20题（算式）']);
  expect(photo.cache.put).not.toHaveBeenCalled();
  expect(provider.calls).toHaveLength(1);
});

it('returns no_items without retry when the only grade item has no question', { meta: { guards: ['R346.2'] } }, async () => {
  const provider = fakeProvider([raw([{ ...item, question: '' }])]);
  const photo = input();
  await expect(gradePhoto(deps(provider), photo)).rejects.toMatchObject({ code: 'no_items' });
  expect(photo.cache.put).not.toHaveBeenCalled();
  expect(provider.calls).toHaveLength(1);
});

it('does not cache a grade the provider already marked partial', { meta: { guards: ['R346.3'] } }, async () => {
  const photo = input();
  const items = [item, { ...item, n: 21, question: '' }];
  const result = await gradePhoto(deps(fakeProvider([raw(items, ['第20题'])])), photo);
  expect(result.skipped).toEqual(['第20题', '第21题']);
  expect(photo.cache.put).not.toHaveBeenCalled();
});

it('keeps a complete-looking token-limited result out of the grading cache', { meta: { guards: ['R346.4'] } }, async () => {
  const photo = input();
  const fake = fakeProvider([raw([item])]);
  const provider = { ...fake, complete: async (req: Parameters<typeof fake.complete>[0]) => ({
    ...await fake.complete(req), finishReason: 'length',
  }) };
  const result = await gradePhoto(deps(provider), photo);
  expect(result.items).toHaveLength(1);
  expect(photo.cache.put).not.toHaveBeenCalled();
  expect(fake.calls).toHaveLength(1);
});

it('keeps other matching rows and sections and reports invalid or capped structures', { meta: { guards: ['R355.1'] } }, async () => {
  const rows = Array.from({ length: 31 }, (_, i) => ({
    n: i + 31, left: `left ${i}`, expected: 'right', selected: ['right'],
  }));
  const brokenRow = { n: 'invalid', left: 'bad row', selected: ['right'] };
  const section = { section: '连线', options: ['right', ...Array(30).fill('another')], rows: [brokenRow, ...rows] };
  const items = Array.from({ length: 31 }, (_, i) => ({ ...item, n: i + 1, ...(i === 30 ? { part: ' 答 ' } : {}) }));
  const provider = fakeProvider([JSON.stringify({
    subject: 'math', items, matching: [section, { section: '词语', options: 'bad', rows: [{ n: 85, left: '词' }] }],
  })]);
  const photo = input();
  const result = await gradePhoto(deps(provider), photo);
  expect(result.items.map(it => it.n)).toEqual(Array.from({ length: 59 }, (_, i) => i + 1));
  expect(result.skipped).toEqual(['第31题（答）', '连线第1题', '连线第60题', '连线第61题', '连线第31个选项', '词语第85题']);
  expect(result.rightOptions).toHaveLength(30);
  expect(photo.cache.put).not.toHaveBeenCalled();
});

it('reuses a cached grade when only the model reported a photo cut-off', { meta: { guards: ['R355.4'] } }, async () => {
  const provider = fakeProvider([raw([item], ['第20题'])]);
  const photo = input();
  const values = new Map<string, import('./parse').GradeReply>();
  const cache = { ...photo.cache, get: (key: string) => values.get(key) ?? null,
    put: (key: string, reply: import('./parse').GradeReply) => { values.set(key, reply); } };
  const fresh = await gradePhoto(deps(provider), { ...photo, cache });
  const cached = await gradePhoto(deps(provider), { ...photo, cache });
  expect(fresh.cached).toBe(false);
  expect(cached).toMatchObject({ cached: true, skipped: ['第20题'] });
  expect(provider.calls).toHaveLength(1);
});


it('names unreadable matching groups and preserves the intact section with its trimmed heading', { meta: { guards: ['R355.12'] } }, () => {
  const valid = { section: ' 词语 ', options: ['right'], rows: [{ n: 2, left: 'left', expected: 'right' }] };
  const result = parseGradeValue({ items: [item], matching: [null, { section: '  ', options: ['right'], rows: 'bad' }, valid] }, false);
  expect(result.items.map(it => it.n)).toEqual([19]);
  expect(result.skipped).toEqual(['第1组连线', '第2组连线']);
  expect(result.matching).toEqual([{ ...valid, section: '词语' }]);
});

it('preserves ordinary questions when the matching collection itself has the wrong shape', { meta: { guards: ['R355.13'] } }, () => {
  const result = parseGradeValue({ items: [item], matching: false }, false);
  expect(result.items.map(it => it.n)).toEqual([19]);
  expect(result.skipped).toEqual(['连线题']);
  expect(result.matching).toEqual([]);
});

it('keeps a graded page when the model writes null for the right column or capitalises the subject', { meta: { guards: ['R359.3'] } }, async () => {
  const provider = fakeProvider([JSON.stringify({ subject: ' English ', title: 't', rightOptions: null, items: [{ ...item, check: { kind: 'none' } }] })]);
  const result = await gradePhoto(deps(provider), input());
  expect([result.items.length, result.subject]).toEqual([1, 'english']);
  expect(provider.calls).toHaveLength(1);
});

it('names each of two damaged unnumbered items by its own place on the page', { meta: { guards: ['R359.4'] } }, async () => {
  const provider = fakeProvider([JSON.stringify({ subject: 'math', title: '口算', items: [null, { question: '' }, { ...item, n: 3 }] })]);
  const result = await gradePhoto(deps(provider), input());
  expect(result.items.map(it => it.n)).toEqual([3]);
  expect(result.skipped).toEqual(['第1题', '第2题']);
});

it('keeps the graded questions and names a right column in the wrong shape, uncached', { meta: { guards: ['R359.7'] } }, async () => {
  for (const rightOptions of ['a. happy', [null], [{ toString: null }], ['a. happy', ' ']]) {
    const provider = fakeProvider([JSON.stringify({ subject: 'english', rightOptions, items: [item] })]);
    const photo = input();
    expect(await gradePhoto(deps(provider), photo)).toMatchObject({ items: [{ n: 19 }], skipped: ['右边的选项'] });
    expect(photo.cache.put).not.toHaveBeenCalled();
    expect(provider.calls).toHaveLength(1);
  }
});

it('names both damaged steps of one question when the model numbers them', { meta: { guards: ['R359.8'] } }, async () => {
  const items = [{ n: 5, part: 1, question: '' }, { n: 5, part: 2, question: '' }, item];
  expect((await gradePhoto(deps(fakeProvider([JSON.stringify({ subject: 'math', items })])), input())).skipped).toEqual(['第5题（1）', '第5题（2）']);
});

it('keeps a readable right column, and never lets a missing or broken one sink a notes page', { meta: { guards: ['R359.9'] } }, () => {
  const parse = (reply: object) => parseGradeValue({ subject: 'english', items: [item], ...reply }, false);
  expect(parse({ rightOptions: ['a. happy', 2] })).toMatchObject({ rightOptions: ['a. happy', '2'], skipped: [] });
  for (const rightOptions of [null, undefined]) expect(parse({ rightOptions }).skipped).toEqual([]);
  expect(parse({ rightOptions: 'broken', items: [], points: [{ text: 'Key', explain: '讲解' }] }).skipped).toEqual([]);
  const matching = [{ section: '连线', options: ['A. Hello'], rows: [{ n: 1, left: 'Hi', expected: 'A' }] }];
  expect(parse({ rightOptions: ['A. Hello', null], items: [], matching }).skipped).toEqual(['右边的选项']);
  expect(parse({ items: [{ question: '  ' }] })).toMatchObject({ items: [], skipped: ['第1题'] });
});
