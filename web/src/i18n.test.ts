import { describe, it, expect } from 'vitest';
import { t, STRINGS } from './i18n';

describe('i18n', () => {
  it('fills placeholders', () => {
    expect(t('zh', 'score', { a: 3, b: 5 })).toBe('答对 3 / 5 题');
    expect(t('en', 'score', { a: 3, b: 5 })).toBe('3 of 5 right');
  });
  it('zh and en have the same keys', () => {
    expect(Object.keys(STRINGS.en).sort()).toEqual(Object.keys(STRINGS.zh).sort());
  });
});
