export const EXPECTED_K_NOTE = {
  id: 'K-note', scope: 'single',
  question: "Does the explanation use the method of the note on this question's own numbers or words?",
  examples: {
    pass: '13 − 8, note 平十法: “13 先减 3 是 10，10 再减 5 是 5。”',
    pass_borderline: 'uses the method without its name',
    fail: 'says 平十法, then uses 破十法',
    fail_borderline: 'shows the method on other numbers, not on 13 − 8',
  },
  not_applicable: 'no note fits the question',
};

export const EXPECTED_E_MISTAKE = {
  id: 'E-mistake', scope: 'single',
  question: 'Does the explanation deal with the mistake in her answer?',
  examples: {
    pass: '13 − 8 = 6: “6 多了 1 个。3 加 2 是 5，再数一次。”',
    pass_borderline: 'names the mistake only in its last sentence',
    fail: 'explains 13 − 8 well and never mentions her 6',
    fail_borderline: '“6 不对哦。” It does not say why',
  },
  not_applicable: 'she left it blank',
};
