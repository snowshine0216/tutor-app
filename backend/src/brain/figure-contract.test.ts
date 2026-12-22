// T107 C1 · figure.extract contract: reading and grading items are text-only, diagram (regions) or uncertain.
import { describe, expect, it } from 'vitest';
import { parseGrade as parseGradeWith } from './parse';
import { parseLesson as parseLessonWith, readPrompt } from './reading';
import { gradePrompt } from './prompts';

// These are the figures-ON contract tests (FIGURES_ENABLED set); the off behaviour is in figures/flag-off.test.ts.
const parseGrade = (raw: string) => parseGradeWith(raw, true);
const parseLesson = (raw: string) => parseLessonWith(raw, true);

const region = { x: 0.1, y: 0.2, w: 0.5, h: 0.3 };
const gradeWith = (figure?: unknown) => JSON.stringify({
  subject: 'math', title: 't',
  items: [{ n: 1, question: '数一数，有几个正方体？', student_answer: '2', correct_answer: '2', is_correct: true, ...(figure === undefined ? {} : { figure }) }],
});
const lessonWith = (figure?: unknown) => JSON.stringify({
  subject: 'math', visibleLabels: ['1'],
  questions: [{ label: '1', kind: 'other', sentence: '数一数，有几个正方体？', meaning: '数正方体', prompt: '有几个？', ...(figure === undefined ? {} : { figure }) }],
});

describe('T107 C1 figure.extract contract', () => {
  it('keeps a valid diagram, a text-only item and an uncertain item (grading and reading)', () => {
    const diagram = { kind: 'diagram', regions: [region, { x: 0, y: 0.6, w: 1, h: 0.4 }], orientation: 90 };
    expect(parseGrade(gradeWith(diagram)).items[0].figure).toEqual(diagram);
    expect(parseGrade(gradeWith({ kind: 'text-only' })).items[0].figure).toEqual({ kind: 'text-only' });
    expect(parseGrade(gradeWith({ kind: 'uncertain' })).items[0].figure).toEqual({ kind: 'uncertain' });
    expect(parseLesson(lessonWith(diagram)).questions[0].figure).toEqual(diagram);
    expect(parseLesson(lessonWith({ kind: 'text-only' })).questions[0].figure).toEqual({ kind: 'text-only' });
  });

  it('old recordings without the field still parse and carry no figure', () => {
    expect(parseGrade(gradeWith()).items[0]).not.toHaveProperty('figure');
    expect(parseLesson(lessonWith()).questions[0]).not.toHaveProperty('figure');
  });

  it.each([
    ['clipped past the right edge', { kind: 'diagram', regions: [{ x: 0.6, y: 0, w: 0.6, h: 0.5 }] }],
    ['negative origin', { kind: 'diagram', regions: [{ x: -0.1, y: 0, w: 0.5, h: 0.5 }] }],
    ['zero width', { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0, h: 0.5 }] }],
    ['pixel coordinates', { kind: 'diagram', regions: [{ x: 120, y: 80, w: 400, h: 300 }] }],
    ['NaN as a string', { kind: 'diagram', regions: [{ x: 'NaN', y: 0, w: 0.5, h: 0.5 }] }],
    ['no regions', { kind: 'diagram', regions: [] }],
    ['too many regions', { kind: 'diagram', regions: Array.from({ length: 9 }, () => region) }],
    ['one bad region among good ones', { kind: 'diagram', regions: [region, { x: 2, y: 0, w: 1, h: 1 }] }],
    ['bad orientation', { kind: 'diagram', regions: [region], orientation: 45 }],
    ['unknown kind', { kind: 'picture', regions: [region] }],
    ['a bare string', 'diagram'],
    ['a number', 7],
  ])('degrades %s to uncertain, never a crash and never a guessed region', (_name, figure) => {
    expect(parseGrade(gradeWith(figure)).items[0].figure).toEqual({ kind: 'uncertain' });
    expect(parseLesson(lessonWith(figure)).questions[0].figure).toEqual({ kind: 'uncertain' });
  });

  it('a text-only item never carries regions', () => {
    const f = parseGrade(gradeWith({ kind: 'text-only', regions: [region] })).items[0].figure;
    expect(f).toEqual({ kind: 'text-only' });
  });

  it('keeps each item\'s own figure when several items have figures', () => {
    const raw = JSON.stringify({ subject: 'math', title: 't', items: [
      { n: 1, question: 'a?', student_answer: '1', correct_answer: '1', is_correct: true, figure: { kind: 'diagram', regions: [region] } },
      { n: 2, part: '(1)', question: 'b?', student_answer: '1', correct_answer: '1', is_correct: true, figure: { kind: 'text-only' } },
      { n: 2, part: '(2)', question: 'b?', student_answer: '1', correct_answer: '1', is_correct: true },
    ] });
    expect(parseGrade(raw).items.map((i) => i.figure?.kind)).toEqual(['diagram', 'text-only', undefined]);
  });

  it('asks for regions in the same photo call, in the existing reading and grading prompts (prompt test)', () => {
    for (const p of [gradePrompt('auto', true), readPrompt('', '', true)]) {
      expect(p).toContain('"figure"');
      expect(p).toContain('text-only');
      expect(p).toContain('uncertain');
      expect(p).toMatch(/normalized|0 to 1|0..1/);
      expect(p).toMatch(/x.*y.*w.*h/s);
    }
  });
});
