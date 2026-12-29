import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { gradePatch, noteError, parseAge, safeProfileValues, textbookError } from './profile-form';
import { ProfileFields } from './ProfileFields';

const grades = [
  { id: 'g1', label: { zh: '一年级', en: 'Grade 1' }, usualAge: 7 },
  { id: 'g-test', label: { zh: '测试年级', en: 'Grade Test' }, usualAge: 9 },
];

describe('learner profile form helpers', () => {
  it('handles an older server without profile fields and an unknown stored grade', () => {
    expect(safeProfileValues({}, grades)).toEqual({ grade: 'g1', age: 7, textbook: '人教版', learnerNote: '' });
    expect(safeProfileValues({ grade: 'g-future', age: 8, textbook: '苏教版', learnerNote: '怕计时' }, grades)).toEqual({
      grade: 'g1', age: 8, textbook: '苏教版', learnerNote: '怕计时',
    });
  });

  it('updates age on grade change only when age is current grade usual age and none was typed this visit', { meta: { guards: ['R364.12'] } }, () => {
    expect(gradePatch('g-test', grades, 'g1', 7, false)).toEqual({ grade: 'g-test', age: 9 });
    expect(gradePatch('g-test', grades, 'g1', 7, true)).toEqual({ grade: 'g-test' });
    expect(gradePatch('g-test', grades, 'g1', 8, false)).toEqual({ grade: 'g-test' });
    expect(gradePatch('g-test', grades, 'g1', 8, true)).toEqual({ grade: 'g-test' });
  });

  it('accepts only whole numbers 5 to 12 for age', () => {
    expect(parseAge('7')).toBe(7);
    expect(parseAge('5')).toBe(5);
    expect(parseAge('12')).toBe(12);
    expect(parseAge('7.5')).toBeNull();
    expect(parseAge('4')).toBeNull();
    expect(parseAge('13')).toBeNull();
    expect(parseAge('abc')).toBeNull();
    expect(parseAge('')).toBeNull();
  });

  it('renders note textarea without UTF-16 maxLength trap so emoji counts match the server', { meta: { guards: ['R364.10'] } }, () => {
    const html = renderToStaticMarkup(
      createElement(ProfileFields, { settings: { grade: 'g1', age: 7, textbook: '人教版', learnerNote: '' }, grades, onSave: async () => true, onError: () => {} }),
    );
    expect(html).not.toMatch(/<textarea[^>]*maxlength=/i);
    expect(html).toContain('aria-invalid="false"');
    expect(noteError('😀'.repeat(200))).toBeNull();
    expect(noteError('😀'.repeat(201))).toContain('200');
    expect(textbookError('人教"版')).toContain('换行或引号');
    expect(textbookError('人教\n版')).toContain('换行或引号');
  });
});
