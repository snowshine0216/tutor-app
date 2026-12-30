import { describe, expect, it } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { buildQuestionRows, type QuestionRow } from './question-list';

const LABELS = ['1', '2', '2(1)', '2(2)', '2（3）', '3', '4(1)', '4(2)', '10', 'bonus', '附加题', ''];
const STEMS = ['Look at the picture. Which one is ', '小明有5个苹果，', ''];

const makeRng = (seed: number) => {
  let state = seed >>> 0;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 0x100000000; };
};

const sampleCase = (rand: () => number): Lesson => {
  const qCount = Math.floor(rand() * 18);
  const sCount = Math.floor(rand() * 8);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const questions: LessonQuestion[] = Array.from({ length: qCount }, (_, i) => ({
    n: i + 1, label: pick(LABELS), sentence: `${pick(STEMS)}${rand() < 0.2 ? '' : `item ${i}?`}`,
    meaning: '', prompt: '', keywords: [], options: [],
  }));
  return { id: 'rand', subject: 'english', questions, skipped: Array.from({ length: sCount }, () => pick(LABELS)) };
};

const checkRows = (data: Lesson) => {
  const rows = buildQuestionRows(data);
  const skipped = data.skipped ?? [];
  expect(rows.length).toBe(data.questions.length + skipped.length);
  const readable = rows.filter((r): r is Extract<QuestionRow, { kind: 'question' }> => r.kind === 'question');
  expect(readable.map((r) => r.qIndex)).toEqual(data.questions.map((_, i) => i));
  const skippedRows = rows.filter((r) => r.kind === 'skipped');
  expect(skippedRows.map((r) => r.label).sort()).toEqual(skipped.map((s) => s.trim() || '？').sort());
  expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  rows.forEach((r) => {
    expect(r.label.trim().length).toBeGreaterThan(0);
    if (r.kind === 'question') expect(r.preview.trim().length).toBeGreaterThan(0);
  });
};

describe('question-list seeded random property test', () => {
  it('seeded random test: rows equal all questions plus all skipped, keeping readable order and never empty', { meta: { guards: ['R406.8'] } }, () => {
    const rand = makeRng(159001);
    const start = performance.now();
    let rounds = 0;
    while (performance.now() - start < 2000 || rounds < 500) {
      checkRows(sampleCase(rand));
      rounds += 1;
    }
    expect(rounds).toBeGreaterThanOrEqual(500);
  });
});
