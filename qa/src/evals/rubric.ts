// The rubric of the practice and explanation judge (T53b; qa/evals/practice/rubric.md explains it). One list for the
// parent's labels (zh) and the judge's prompt (en), so both answer the same yes/no questions.
export type Criterion = { id: string; zh: string; en: string };
export type RubricKind = 'practice' | 'explain';

export const CRITERIA: Record<RubricKind, readonly Criterion[]> = {
  practice: [
    { id: 'P1', zh: '一年级孩子能自己读懂每道题（字句短、词简单）', en: 'A Grade 1 child can read and understand every question on her own: short sentences, simple words.' },
    { id: 'P2', zh: '这些题练的是标明的技能', en: 'The questions train the named skill (not another skill).' },
    { id: 'P3', zh: '从易到难，难度递进合理', en: 'Difficulty goes from easy to harder in sensible steps; no question is far too hard for Grade 1.' },
    { id: 'P4', zh: '提示能帮她想下一步，又不直接给出答案', en: 'Each hint helps her find the next step without giving the answer.' },
  ],
  explain: [
    { id: 'E1', zh: '句子短，7 岁孩子听得懂', en: 'Short sentences a 7-year-old can follow when read aloud.' },
    { id: 'E2', zh: '一步一步引导，而不是一上来就说答案', en: 'Guides step by step instead of giving the answer at once.' },
    { id: 'E3', zh: '方法正确，和这道题对得上；过十的加减用凑十法 / 破十法，不是一个一个数', en: 'The method is mathematically right and fits this exact question; adding or subtracting across ten (within 20) uses the Grade 1 make-ten / break-ten method (凑十法 / 破十法) through 10, not counting one by one.' },
    { id: 'E4', zh: '语气温暖鼓励，不批评', en: 'Warm and encouraging; never scolds.' },
  ],
};
