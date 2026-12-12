import { describe, expect, it } from 'vitest';
import { gradePhoto } from './grade';
import { fakeProvider } from './fake';
import { parseGrade } from './parse';

const options = ['e. happy and smiling', 'h. toys you can build with', 'c. not kind', 'f. shows good manners', 'a. makes people laugh', 'g. shows courage', 'd. shows bad manners', 'b. caring and helpful'];
const words = ['blocks', 'polite', 'rude', 'mean', 'kind', 'funny', 'cheerful', 'brave'];
const keys = ['h', 'f', 'd', 'c', 'b', 'a', 'e', 'g'];
const rows = words.map((left, i) => ({ n: i + 1, left, selected: [keys[i]], expected: keys[i], read_confidence: 0.95 }));
const input = (matching: object[], items: object[] = []) => JSON.stringify({ subject: 'english', title: 'Words and sentences', items, matching });
const run = (raw: string) => gradePhoto({ provider: fakeProvider([raw]), effort: 'low', record: () => {}, now: () => new Date() }, { image: { mime: 'image/jpeg', base64: 'AA' }, subject: 'english' });

describe('matching rows on a mixed worksheet', () => {
  it('preserves the exact right column and grades all eight rows even when normal items omit the section', async () => {
    const out = await run(input([{ section: 'Match the word', options, rows }], [{ n: 1, question: 'She says please and thank you', student_answer: 'polite', correct_answer: 'polite', is_correct: true }]));
    expect(out.rightOptions).toEqual(options);
    expect(out.items).toHaveLength(9);
    expect(out.items.filter((it) => it.check?.kind === 'match').map((it) => [it.student_answer, it.is_correct])).toEqual(keys.map((k) => [k, true]));
  });
  it('keeps a crossing line uncertain and a clearly wrong endpoint wrong', async () => {
    const out = await run(input([{ section: 'Match the word', options, rows: [{ ...rows[0], selected: ['a', 'h'], read_confidence: 0.4 }, { ...rows[1], selected: ['h'] }] }]));
    expect(out.items[0]).toMatchObject({ suspect: true, read_confidence: 0.4 });
    expect(out.items[1]).toMatchObject({ student_answer: 'h', correct_answer: 'f', is_correct: false });
  });
  it('surfaces a row whose endpoint was omitted instead of silently dropping it', async () => {
    const { selected: _selected, ...missing } = rows[0]!;
    const out = await run(input([{ section: 'Match the word', options, rows: [missing] }]));
    expect(out.items).toHaveLength(1);
    expect(out.items[0]).toMatchObject({ suspect: true });
  });
  it('retains matching through schema validation', () => {
    expect(parseGrade(input([{ section: 'Match the word', options, rows }])).matching?.[0]?.options).toEqual(options);
  });
});

describe('matching evidence after correction', () => {
  it('rechecks a parent-corrected endpoint deterministically', async () => {
    const { verifyItem } = await import('@tutor/shared');
    const out = await run(input([{ section: 'Match the word', options, rows: [{ ...rows[0], selected: ['a', 'h'], read_confidence: 0.4 }] }]));
    expect(verifyItem({ ...out.items[0]!, student_answer: 'h' })).toMatchObject({ suspect: false, is_correct: true, correct_answer: 'h' });
  });
  it('preserves a clearly unconnected row as blank and an unknown key as uncertain', async () => {
    const out = await run(input([{ section: 'Match the word', options, rows: [{ ...rows[0], selected: [] }, { ...rows[1], expected: undefined }] }]));
    expect(out.items[0]).toMatchObject({ student_answer: '', error_type: 'blank' });
    expect(out.items[1]).toMatchObject({ suspect: true });
  });
});
