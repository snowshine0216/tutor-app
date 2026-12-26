// T107 C1 · FUZZ evidence: malformed model replies (truncation, wrong types, wrong envelope). Separate from the region property run.
import { describe, expect, it } from 'vitest';
import { parseGrade } from './parse';
import { parseLesson } from './reading';

const gradeJson = JSON.stringify({ subject: 'math', title: 't', items: [
  { n: 1, question: 'q?', student_answer: '2', correct_answer: '2', is_correct: true, figure: { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.4 }], orientation: 0 } },
] });
const lessonJson = JSON.stringify({ subject: 'math', questions: [
  { label: '1', kind: 'other', sentence: 'q?', meaning: 'm', prompt: 'p?', figure: { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.4 }] } },
] });

const outcome = (parse: (s: string) => unknown, raw: string): 'parsed' | 'rejected' => {
  try { parse(raw); return 'parsed'; } catch (e) { expect(e, raw).toBeInstanceOf(Error); return 'rejected'; }
};
const WRONG_TYPES: unknown[] = [null, true, 0, -1, 1e999, 'x', [], [1, 2], {}, { kind: 5 }, { kind: 'diagram' }, { kind: 'diagram', regions: 'all' },
  { kind: 'diagram', regions: [null] }, { kind: 'diagram', regions: [[0, 0, 1, 1]] }, { kind: 'diagram', regions: { x: 0, y: 0, w: 1, h: 1 } },
  { kind: 'diagram', regions: [{ x: [0], y: {}, w: true, h: null }] }, { kind: ['diagram'] }];

describe('T107 C1 figure fuzz (bounded)', () => {
  it('every truncation of a valid reply is rejected cleanly or parsed with a well-formed figure, never hangs or crashes', () => {
    for (const [parse, raw] of [[parseGrade, gradeJson], [parseLesson, lessonJson]] as const) {
      for (let cut = 0; cut < raw.length; cut += 1) outcome(parse, raw.slice(0, cut));
      expect(outcome(parse, raw)).toBe('parsed');
    }
  });

  it('wrong-typed figure values parse, and degrade to uncertain or stay absent (never a thrown error, never regions)', () => {
    for (const bad of WRONG_TYPES) {
      const g = parseGrade(JSON.stringify({ subject: 'math', title: 't', items: [{ n: 1, question: 'q?', student_answer: '', correct_answer: '', is_correct: false, figure: bad }] }));
      const f = g.items[0].figure;
      expect(f === undefined || f.kind === 'uncertain', JSON.stringify(bad)).toBe(true);
    }
  });

  it('wrong envelopes are rejected as errors', () => {
    for (const raw of ['[]', '{"items":5}', '{"figure":{"kind":"diagram"}}', 'no json', '{"items":[{"figure":', '']) {
      expect(outcome(parseGrade, raw), raw).toBe('rejected');
    }
    for (const raw of ['{"questions":[]}', '{"questions":[{"figure":{}}]}', '{"subject":"math","questions":"x"}']) {
      expect(outcome(parseLesson, raw), raw).toBe('rejected');
    }
  });

  it('names a malformed item inside a valid grading envelope', { meta: { guards: ['R355.11'] } }, () => {
    expect(parseGrade('{"items":[5]}')).toMatchObject({ items: [], skipped: ['第1题'], omitted: ['第1题'] });
  });

  const inside = (r: { x: number; y: number; w: number; h: number }) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 && r.y + r.h <= 1 && r.w > 0 && r.h > 0;
  const gradeWith = (figure: unknown) => JSON.stringify({ subject: 'math', title: 't', items: [{ n: 1, question: 'q?', student_answer: '', correct_answer: '', is_correct: false, figure }] });

  it('a seeded mutation sweep over the figure object keeps every parsed figure inside the contract', () => {
    const base = { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.4 }] };
    const values: unknown[] = [0, 1, -1, 0.5, Number.NaN, 1e999, '0.5', null, [], {}, 'x'];
    for (const key of ['x', 'y', 'w', 'h']) for (const v of values) {
      const raw = gradeWith({ ...base, regions: [{ ...base.regions[0], [key]: v }] });
      const f = parseGrade(raw).items[0].figure;
      if (f?.kind === 'diagram') expect(f.regions.every(inside), raw).toBe(true);
    }
  });
});
