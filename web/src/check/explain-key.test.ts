// F08: two questions that differ only in their printed choices or skill are two explanations, each with its own note
// pick; confirming and regrading ask /api/explain again only for a reading that changed (R11).
import { describe, expect, it } from 'vitest';
import type { GradedItem } from '@tutor/shared';
import { applyEdits, exKey, explainInput, mergeRegrade, toExplain, withExplanations, type RegradeResult } from './view';

const stem = { question: 'Choose the correct answer.', student_answer: 'B', correct_answer: 'A', is_correct: false } as GradedItem;
const articles = { ...stem, options: ['A. a', 'B. an'], skill: '冠词' };
const pronouns = { ...stem, options: ['A. he', 'B. she'], skill: '代词' };
const other = { question: '“树”的拼音', student_answer: 'su', correct_answer: 'shù', is_correct: false } as GradedItem;
const graded = [articles, pronouns, other]; // no n yet: the confirm step fills it in

/** The bodies /api/explain gets from the Check page: one when the photo is graded, one more at confirm if anything is new. */
const requests = (edits: Record<number, string>, verdict: Partial<RegradeResult> = {}) => {
  const first = toExplain(graded, {}, []);
  const { items, redo } = applyEdits(graded, edits);
  // the regrade answers with the verdict alone: no options, no skill
  const marked = mergeRegrade(items, redo.map(({ i, n }) => ({ i, n, is_correct: false, correct_answer: '', error_type: 'x', ...verdict })));
  const answered = Object.fromEntries(first.map((it) => [exKey(it), {}]));
  const waiting = toExplain(marked, {}, first.map(exKey));
  expect(toExplain(marked, answered, [])).toEqual(waiting); // the same whether the first reply has arrived or not
  return [first, waiting].filter((list) => list.length).map((list) => list.map(explainInput));
};

describe('explanation key (F08)', () => {
  it('asks for both questions that share a stem, and shows each its own explanation', { meta: { guards: ['R249.1'] } }, () => {
    expect(toExplain([articles, pronouns], {}, []).map((x) => x.skill)).toEqual(['冠词', '代词']);
    expect(exKey({ ...articles, skill: undefined })).not.toBe(exKey({ ...pronouns, skill: undefined })); // choices alone
    expect(exKey({ ...articles, options: undefined })).not.toBe(exKey({ ...pronouns, options: undefined })); // skill alone
    const shown = withExplanations([articles, pronouns], { [exKey(articles)]: { explain_zh: '冠词' }, [exKey(pronouns)]: { explain_zh: '代词' } });
    expect(shown.map((x) => x.explain_zh)).toEqual(['冠词', '代词']);
  });
  it('makes one request for unchanged questions through confirm, also when another one is regraded', { meta: { guards: ['R249.2'] } }, () => {
    expect(requests({}).map((body) => body.length)).toEqual([3]);
    expect(requests({ 2: 'shu4' }).map((body) => body.length)).toEqual([3]); // right by the answer key
    expect(requests({ 2: 'sū' }, { is_correct: true }).map((body) => body.length)).toEqual([3]);
  });
  it('asks once more for the one edited question, with its choices and skill kept through the regrade', { meta: { guards: ['R249.3'] } }, () => {
    const [, second, ...more] = requests({ 0: 'C' });
    expect(second).toEqual([expect.objectContaining({ student: 'C', options: articles.options, skill: '冠词' })]);
    expect(more).toEqual([]);
  });
  it('reads no options or skill the same as empty ones', () => {
    expect(exKey({ ...stem, options: [], skill: '' })).toBe(exKey(stem));
  });
});
