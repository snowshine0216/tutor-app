import { expect, it, vi } from 'vitest';
import { needsConfirm, voiceSheetOf } from '@tutor/shared';
import { fakeProvider } from './fake';
import { gradePhoto } from './grade';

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
  const result = await gradePhoto(deps(fakeProvider([raw([item], ['第20题'])])), photo);
  expect(result.skipped).toEqual(['第20题']);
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
