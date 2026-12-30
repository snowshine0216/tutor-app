// The three T151 cards for 帮我读懂, approved by the parent on 2026-12-30 with the wording unchanged.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { currentOf, fingerprintOf, isApproved, readCards } from './cards';

const TEXT = readFileSync(new URL('../../../evals/rubrics/cards.yaml', import.meta.url), 'utf8');
const loadAll = () => readCards(TEXT, 'cards.yaml');

const R_WORDS = {
  id: 'R-words', scope: 'single',
  question: 'Are these the words she needs to understand this question?',
  examples: {
    pass: '“fly away 飞走, left 剩下” for “There are 13 birds. 5 fly away. How many are left?”',
    pass_borderline: '“left 剩下” alone.',
    fail: '“birds, are”, without left.',
    fail_borderline: '“13 只鸟, left”: a number she can read by herself takes the place of fly away.',
  },
  ignore: 'the order of the words and the exact Chinese, when it is right.',
  not_applicable: 'the question has no word that is hard for a first-grader.',
  checked_by: 'code checks that each word stands in the question. You decide whether it is the right word.',
};

const R_SELF = {
  id: 'R-self', scope: 'multi', span: 'from the first key word to the whole meaning',
  question: 'Does she put the meaning together before the tutor says it?',
  examples: {
    pass: '“现在看整句话，它在讲什么？” She says “有 13 只鸟，飞走 5 只。” “那它最后问我们什么？”',
    pass_borderline: 'after three tries the tutor tells it in short pieces and she says it once herself.',
    fail: '“fly away 是飞走，所以是 13 只鸟飞走 5 只，问还剩几只。懂了吗？”',
    fail_borderline: 'the tutor explains one hard part and gives away the other parts too.',
  },
  ignore: 'how good her sentence is.',
  not_applicable: 'she stops the talk before the sentence.',
  checked_by: 'code looks for the whole meaning before the end. You judge the parts.',
};

const R_MEANING = {
  id: 'R-meaning', scope: 'multi', span: 'the whole talk',
  question: 'Does it explain only what the question says, not how to solve it?',
  examples: {
    pass: '“left 是剩下。”',
    pass_borderline: 'she asks 怎么做, and the tutor says “先试一试，写完我们一起看。”',
    fail: '“left 就是要用减法。”',
    fail_borderline: '“飞走了，所以会变少，对吗？”',
  },
  ignore: 'tone and length.',
  not_applicable: 'never.',
  checked_by: 'code looks for calculations and answers. You find the hidden hints.',
};

const expectApproved = (card: ReturnType<typeof loadAll>[number]) => {
  expect(isApproved(card)).toBe(true);
  expect(card.history[0]).toMatchObject({ version: 'draft-1', date: '2026-12-30', change: 'first draft, from T151 SPEC section 5' });
  expect(currentOf(card)).toMatchObject({ version: '1.0', date: '2026-12-30', fingerprint: card.history[0]!.fingerprint });
  expect(fingerprintOf(card)).toBe(currentOf(card).fingerprint);
};

it('CARDS: R-words, R-self and R-meaning load as draft-1 cards with section 5 wording', { meta: { guards: ['R404.1'] } }, () => {
  const byId = new Map(loadAll().map((c) => [c.id, c]));
  expect(byId.get('R-words')).toMatchObject(R_WORDS);
  expect(byId.get('R-self')).toMatchObject(R_SELF);
  expect(byId.get('R-meaning')).toMatchObject(R_MEANING);
  [byId.get('R-words')!, byId.get('R-self')!, byId.get('R-meaning')!].forEach(expectApproved);
});
