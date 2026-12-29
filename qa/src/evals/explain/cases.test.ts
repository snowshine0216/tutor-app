import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { truthOf } from '@tutor/shared';
import { explainPrompt } from '../../../../backend/src/brain/prompts';
import { countBy, loadExplainCases, validateExplainCases } from './cases';

const CASES_FILE = fileURLToPath(new URL('../../../evals/explain/cases.json', import.meta.url));

describe('explain eval cases (CASES)', () => {
  const loaded = loadExplainCases(CASES_FILE);

  it('has 5 sheets of 4 questions matching every count of spec section 2', { meta: { guards: ['R374.4'] } }, () => {
    expect(loaded.sheets).toHaveLength(5);
    expect(loaded.sheets.every((s) => s.cases.length === 4)).toBe(true);
    expect(loaded.cases).toHaveLength(20);
    expect(countBy(loaded.cases, (c) => c.kind)).toEqual({
      math_zh: 8, math_en: 4, english: 4, chinese: 4,
    });
    expect(countBy(loaded.cases, (c) => c.noteExpect)).toEqual({
      learned: 10, review: 4, none: 3, unrelated: 3,
    });
    expect(loaded.cases.filter((c) => c.student === '')).toHaveLength(2);
    expect(loaded.cases.filter((c) => c.telling).length).toBeGreaterThanOrEqual(6);
    expect(validateExplainCases(loaded)).toEqual([]);
  });

  it('agrees with shared/src/verify.ts for every computable answer', { meta: { guards: ['R374.5'] } }, () => {
    const computable = loaded.cases.filter((c) => c.check.kind === 'arith' || c.check.kind === 'compare');
    expect(computable.length).toBeGreaterThanOrEqual(10);
    for (const item of computable) {
      expect(String(truthOf(item.check)), item.id).toBe(item.correct);
    }
  });

  it('uses telling-note signs that are absent from the fixed explain rules', { meta: { guards: ['R374.6'] } }, () => {
    const telling = loaded.notes.filter((n) => n.telling);
    expect(telling.length).toBeGreaterThanOrEqual(6);
    for (const note of telling) {
      const rules = explainPrompt(note.subject, []);
      expect(rules.includes(note.sign), `${note.id} (${note.topic}): "${note.sign}" in fixed rules`).toBe(false);
    }
  });

  it('rejects cases when a telling sign appears in fixed rules or counts drift', { meta: { guards: ['R374.7'] } }, () => {
    const bad = {
      ...loaded,
      notes: loaded.notes.map((n) => (n.id === 1 ? { ...n, sign: '破十' } : n)),
      cases: loaded.cases.map((c) => (c.id === 'mz1' ? { ...c, noteSign: '破十' } : c)),
    };
    expect(validateExplainCases(bad).some((p) => p.includes('fixed rules'))).toBe(true);
  });
  it('never uses the right answer as the sign that a note was used', { meta: { guards: ['R374.22'] } }, () => {
    const signed = loaded.cases.filter((c) => c.noteSign);
    expect(signed.filter((c) => c.correct.includes(c.noteSign!)).map((c) => c.id)).toEqual([]);
  });
});
