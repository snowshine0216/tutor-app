import { describe, it, expect } from 'vitest';
import { extractJson, parseGrade, parsePractice, parseRegrade } from './parse';

describe('extractJson', () => {
  it('reads clean JSON', () => expect(extractJson('{"a":1}')).toEqual({ a: 1 }));
  it('reads JSON wrapped in prose and code fences', () => expect(extractJson('Here:\n```json\n{"a":1}\n```\nDone')).toEqual({ a: 1 }));
  it('throws on truncated JSON', () => expect(() => extractJson('{"items":[{"n":1')).toThrow());
  it('throws when there is no JSON', () => expect(() => extractJson('sorry')).toThrow(/JSON/));
});

describe('parseGrade', () => {
  it('accepts a compact reply without explanations or hints (D27)', () => {
    const g = parseGrade('{"subject":"math","title":"t","items":[{"n":1,"question":"8+5=","student_answer":"12","read_confidence":0.9,"correct_answer":"13","is_correct":false,"check":{"kind":"arith","expr":"8+5"},"skill":"s","error_type":"careless"}]}');
    expect(g.items[0]).toMatchObject({ student_answer: '12', correct_answer: '13', is_correct: false });
    expect(g.items[0].explain_zh).toBeUndefined();
  });
  const good = {
    subject: 'math', title: '进位加法',
    items: [{ n: 1, question: '8 + 5 =', student_answer: 12, read_confidence: 0.9, correct_answer: 13, is_correct: false,
      check: { kind: 'arith', expr: '8+5' }, skill: '20以内的进位加法', error_type: 'careless', explain_zh: '凑十法', hint_zh: '先凑十' }],
  };
  it('B1 (R48): keeps accepted_answers; a malformed list is dropped, not fatal', () => {
    const item = (acc: string) => `{"subject":"english","title":"t","items":[{"n":1,"question":"q","student_answer":"大小","correct_answer":"size","accepted_answers":${acc},"is_correct":true,"check":{"kind":"none"}}]}`;
    expect(parseGrade(item('["大小"]')).items[0].accepted_answers).toEqual(['大小']);
    expect(parseGrade(item('"大小"')).items[0].accepted_answers).toBeUndefined();
  });
  it('B3 (R49): keeps each question\'s printed options and the sheet\'s instruction and knowledge boxes', { meta: { guards: ['R49.1'] } }, () => {
    const g = parseGrade(JSON.stringify({ subject: 'english', title: 't', notes: ['知识点总结: Where are you from? → I am from + 国家'], items: [
      { n: 1, question: 'A: Where are you from? B: ___', options: ['I am from Canada.', 'I live in China.', 'I am in the U.K.'], student_answer: 'I live in China.', correct_answer: 'I am from Canada.', is_correct: false, check: { kind: 'none' } }] }));
    expect(g.notes).toEqual(['知识点总结: Where are you from? → I am from + 国家']);
    expect(g.items[0].options).toEqual(['I am from Canada.', 'I live in China.', 'I am in the U.K.']);
  });
  it('review: a list over its limit keeps its first entries instead of vanishing', () => {
    const many = (k: number) => Array.from({ length: k }, (_, i) => `o${i}`);
    const g = parseGrade(JSON.stringify({ subject: 'english', title: 't', notes: many(13), items: [
      { n: 1, question: 'q', options: many(11), student_answer: 'a', correct_answer: 'a', accepted_answers: many(9), is_correct: true, check: { kind: 'none' } }] }));
    expect([g.notes?.length, g.items[0].options?.length, g.items[0].accepted_answers?.length]).toEqual([12, 10, 8]);
  });
  it('a numeric arith expr is kept as a formula, not dropped to kind none', () => {
    const r = parseGrade(JSON.stringify({ ...good, items: [{ ...good.items[0], check: { kind: 'arith', expr: 13 } }] }));
    expect(r.items[0].check).toEqual({ kind: 'arith', expr: '13' });
  });
  it('one odd field (n: "3(1)", read_confidence: "high") does not throw away the whole reply', () => {
    const r = parseGrade(JSON.stringify({ ...good, items: [{ ...good.items[0], n: '3(1)', read_confidence: 'high' }, good.items[0]] }));
    expect(r.items).toHaveLength(2);
    expect(r.items[0].n).toBeUndefined();
    expect(r.items[0].read_confidence).toBeUndefined();
  });
  it('accepts a good reply and coerces numbers to strings', () => {
    const r = parseGrade(JSON.stringify(good));
    expect(r.items[0]).toMatchObject({ student_answer: '12', correct_answer: '13', check: { kind: 'arith', expr: '8+5' } });
  });
  it('reads is_correct "false" (string) as false', () => {
    const r = parseGrade(JSON.stringify({ ...good, items: [{ ...good.items[0], is_correct: 'false' }] }));
    expect(r.items[0]?.is_correct).toBe(false);
  });
  it('falls back to check none when the check is malformed', () => {
    const r = parseGrade(JSON.stringify({ ...good, items: [{ ...good.items[0], check: { kind: 'arith' } }] }));
    expect(r.items[0]?.check).toEqual({ kind: 'none' });
  });
  it('defaults an unknown subject to math', () => {
    expect(parseGrade(JSON.stringify({ ...good, subject: 'art' })).subject).toBe('math');
  });
  it('caps items at 30', () => {
    const many = { ...good, items: Array.from({ length: 40 }, () => good.items[0]) };
    expect(parseGrade(JSON.stringify(many)).items).toHaveLength(30);
  });
  it('rejects a reply whose items is not a list', () => {
    expect(() => parseGrade(JSON.stringify({ ...good, items: 'none' }))).toThrow();
  });
});

describe('parsePractice', () => {
  it('runs every item through fixItem: drops empty ones and ones whose key disagrees (9 + 3 ≠ 13)', () => {
    const r = parsePractice(JSON.stringify({ items: [
      { level: 1, q_zh: '9 + 2 = ?', answer: '十一', check: { kind: 'arith', expr: '9+2' } },
      { level: 2 },
      { level: 3, q_zh: '9 + 3 = ?', answer: '13', check: { kind: 'arith', expr: '9+3' } },
    ] }));
    expect(r.items).toEqual([expect.objectContaining({ answer: '11', choices: [] })]);
    expect(r.tip).toBeNull();
  });
  it('reads the printed tip and drops a false worked example', () => {
    const r = parsePractice(JSON.stringify({
      tip: { zh: '凑十法', examples: ['9 + 4 → 9 + 1 = 10，10 + 3 = 13', '8 + 5 = 12'], mistake: '9 + 4 = 12 ✗ 忘了加 3' },
      items: [{ level: 1, q_zh: '9 + 2 = ?', answer: '11', check: { kind: 'arith', expr: '9+2' } }],
    }));
    expect(r.tip).toEqual({ zh: '凑十法', examples: ['9 + 4 → 9 + 1 = 10，10 + 3 = 13'], mistake: '9 + 4 = 12 ✗ 忘了加 3' });
  });
});

describe('parseRegrade', () => {
  it('reads re-marked items', () => {
    expect(parseRegrade('{"items":[{"n":2,"is_correct":true,"correct_answer":"cat","error_type":"none"}]}'))
      .toEqual([{ n: 2, is_correct: true, correct_answer: 'cat', error_type: '' }]);
  });
});

describe('parseGrade: parts, equation checks and skipped questions', () => {
  it('keeps part and the equation check, and returns skipped notes (default [])', () => {
    const r = parseGrade(JSON.stringify({ subject: 'math', title: 't', skipped: ['第2题右边没拍全'], items: [
      { n: 1, part: '算式', question: 'q', student_answer: '19-7=12', correct_answer: '19-7=12', is_correct: true, check: { kind: 'equation' } },
    ] }));
    expect(r.items[0]).toMatchObject({ part: '算式', check: { kind: 'equation' } });
    expect(r.skipped).toEqual(['第2题右边没拍全']);
    expect(parseGrade(JSON.stringify({ subject: 'math', title: 't', items: [] })).skipped).toEqual([]);
  });
});

// T55: cases the mutation run (Stryker) showed no test pinned down.
describe('T55 mutation gaps: reading a model reply', () => {
  const one = (over: Record<string, unknown>) =>
    parseGrade(JSON.stringify({ subject: 'math', title: 't', items: [{ n: 1, question: 'q', student_answer: '1', correct_answer: '1', is_correct: true, ...over }] })).items[0]!;

  it('extractJson names the problem when there is no object, or the braces are the wrong way round', () => {
    expect(() => extractJson('sorry')).toThrow('No JSON object in model reply');
    expect(() => extractJson('} then {')).toThrow('No JSON object in model reply');
  });
  it('a null or missing text field is empty, never the word "null" or "undefined"', () => {
    expect(one({ student_answer: null }).student_answer).toBe('');
    expect(one({ student_answer: undefined }).student_answer).toBe('');
  });
  it('a null or missing optional field stays absent', () => {
    const it0 = one({ explain_zh: null, skill: undefined });
    expect(it0.explain_zh).toBeUndefined();
    expect(it0.skill).toBeUndefined();
  });
  it('is_correct " True " (string, any case, padded) is true', () => {
    expect(one({ is_correct: ' True ' }).is_correct).toBe(true);
  });
  it('error_type "none", null or missing is empty; a real type is kept', () => {
    expect(one({ error_type: 'none' }).error_type).toBe('');
    expect(one({ error_type: null }).error_type).toBe('');
    expect(one({}).error_type).toBe('');
    expect(one({ error_type: 'concept' }).error_type).toBe('concept');
  });
  it('a malformed check falls back to exactly { kind: "none" }', () => {
    expect(one({ check: { kind: 'weird' } }).check).toEqual({ kind: 'none' });
  });
  it('a skipped field that is not a list reads as no skipped questions', () => {
    const r = parseGrade(JSON.stringify({ subject: 'math', title: 't', skipped: 'q3 cut off', items: [] }));
    expect(r.skipped).toEqual([]);
  });
});
