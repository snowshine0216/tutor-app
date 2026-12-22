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
  it('preserves the exact right column and grades all eight rows even when normal items omit the section', { meta: { guards: ['R41.1'] } }, async () => {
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

// G2: 语文园地七(2) 背一背，连一连 — no letters; the top row is the left column (2026-12-14 reply shape).
const zhOptions = ['始于足下', '种豆得豆', '后人乘凉', '更进一步'];
const zhRows = [['千里之行', '始于足下'], ['种瓜得瓜', '种豆得豆'], ['百尺竿头', '更进一步'], ['前人栽树', '后人乘凉']]
  .map(([left, right], i) => ({ n: i + 1, left, selected: [right], expected: right, read_confidence: 0.7 }));
const zh = (matching: object[]) => JSON.stringify({ subject: 'chinese', title: '语文园地七(2)', items: [], matching });

describe('G2 (R66): a 连一连 whose right column has no letters', () => {
  it('G2 (R66): marks lines to unlettered options by their text, never as 连线看不清', { meta: { guards: ['R66.1'] } }, async () => {
    const out = await run(zh([{ section: '三 背一背，连一连。', options: zhOptions, rows: zhRows }]));
    expect(out.items.map((it) => [it.student_answer, it.correct_answer, it.is_correct, Boolean(it.suspect)])).toEqual(
      zhRows.map((r) => [r.expected, r.expected, true, false]));
    expect(out.items.every((it) => it.skill === '连线')).toBe(true);
  });
  it('a wrong line is wrong, an endpoint that is no option stays unclear', async () => {
    const rows = [{ ...zhRows[2], selected: ['后人乘凉'] }, { ...zhRows[3], selected: ['种豆得瓜'] }];
    const out = await run(zh([{ section: '三', options: zhOptions, rows }]));
    expect(out.items[0]).toMatchObject({ student_answer: '后人乘凉', correct_answer: '更进一步', is_correct: false });
    expect(out.items[1]).toMatchObject({ student_answer: '连线看不清', suspect: true });
  });
  it('reads a numbered option by its text or its number', async () => {
    const out = await run(zh([{ section: '三', options: ['1. 始于足下', '2. 种豆得豆'], rows: [{ n: 1, left: '千里之行', selected: ['始于足下'], expected: '1', read_confidence: 0.9 }] }]));
    expect(out.items[0]).toMatchObject({ is_correct: true });
  });
  it('a parent-corrected text endpoint is re-checked by code', async () => {
    const { verifyItem } = await import('@tutor/shared');
    const out = await run(zh([{ section: '三', options: zhOptions, rows: [{ ...zhRows[0], selected: ['种豆得豆', '始于足下'] }] }]));
    expect(out.items[0]).toMatchObject({ suspect: true });
    expect(verifyItem({ ...out.items[0]!, student_answer: '始于足下' })).toMatchObject({ suspect: false, is_correct: true });
  });
  it('an English section keeps its skill', async () => {
    const out = await run(input([{ section: 'Match the word', options, rows }]));
    expect(out.items[0]?.skill).toBe('英语词义连线');
  });
});

// s15 live repeat #0 (2026-12-14): Qwen put the four 连线 rows in items as well as in matching.
const copyOf = (left: string, answer: string) => ({ n: 1, question: `${left} 连一连`, options: zhOptions, student_answer: answer, correct_answer: answer, is_correct: true, check: { kind: 'none' } });

describe('R68: a 连线 row is graded once', () => {
  it('R68: drops an ordinary item that repeats a 连线 row (same left phrase, same endpoint)', { meta: { guards: ['R68.1'] } }, async () => {
    const copies = zhRows.map((r) => copyOf(r.left, r.expected));
    const raw = JSON.stringify({ subject: 'chinese', title: '背一背，连一连', items: copies, matching: [{ section: '背一背，连一连', options: zhOptions, rows: zhRows }] });
    const out = await run(raw);
    expect(out.items).toHaveLength(4);
    expect(out.items.every((it) => it.check?.kind === 'match')).toBe(true);
  });
  it('keeps an item that names a left phrase with another answer, and items of other sections', async () => {
    const other = { n: 4, question: '早晨起来，面向太阳。前面___', part: '前面___', student_answer: '是东', correct_answer: '是东', is_correct: true };
    const raw = JSON.stringify({ subject: 'chinese', title: 't', items: [copyOf('千里之行', '种豆得豆'), other], matching: [{ section: '三', options: zhOptions, rows: zhRows.slice(0, 1) }] });
    const out = await run(raw);
    expect(out.items.map((it) => it.student_answer)).toEqual(['种豆得豆', '是东', '始于足下']);
  });
});
