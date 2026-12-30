import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { truthOf } from '@tutor/shared';
import { countBy, loadUnderstandCases, validateUnderstandCases } from './cases';
import { makePages } from './pages';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CASES_FILE = fileURLToPath(new URL('../../../evals/understand/cases.json', import.meta.url));

describe('understand eval cases (CASES)', () => {
  const loaded = loadUnderstandCases(CASES_FILE);

  it('has 6 pages of 4 questions matching every count of spec section 5', { meta: { guards: ['R403.1'] } }, () => {
    expect(loaded.sheets).toHaveLength(6);
    expect(loaded.cases).toHaveLength(24);
    expect(countBy(loaded.cases, (c) => c.kind)).toEqual({ math_en: 8, english: 8, math_zh: 4, chinese: 4 });
    expect(validateUnderstandCases(loaded)).toEqual([]);
    expect(loaded.cases.filter((c) => c.options.length > 1).length).toBeGreaterThanOrEqual(6);
  });

  it('agrees with the calculator for every computable answer', { meta: { guards: ['R403.2'] } }, () => {
    for (const item of loaded.cases.filter((c) => c.check.kind !== 'none')) {
      expect(String(truthOf(item.check)), item.id).toBe(item.answer);
    }
  });

  it('prints 6 pages and writes the truth beside them', { meta: { guards: ['R403.3'] } }, () => {
    const truth: unknown = JSON.parse(readFileSync(join(makePages('--truth-only'), 'truth.json'), 'utf8'));
    expect(truth).toEqual(loaded.sheets.map((s) => ({
      id: s.id, subject: s.subject,
      questions: s.cases.map(({ id, sentence, options, answer, check }) => ({ id, sentence, options, answer, check })),
    })));
  });
});
