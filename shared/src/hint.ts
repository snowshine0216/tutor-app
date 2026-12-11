// Pure: does a hint give the answer away? A hint is shown after one wrong try, so it points to the next step and never
// holds the answer (CLAUDE.md: guide step by step, never the answer at once). T53a found 25 of 36 practice hints did.
// Chinese characters and words are not judged: 大 inside 大的数在左边 is no answer, and a lost good hint costs more.
const CMP = ['>', '<', '='];
const squeeze = (s: string) => s.replace(/\s/g, '').replace(/＝/g, '=').replace(/＞/g, '>').replace(/＜/g, '<');
const CALCULATION = /\d+(?:[+\-−×÷]\d+)+=\d+/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const givesAnswer = (text: string, answer: string): boolean => {
  const a = answer.trim();
  if (!a || !text) return false;
  if (/^\d+$/.test(a)) return new RegExp(`(?<![\\d.])${a}(?![\\d.])`).test(text);
  if (CMP.includes(a)) {
    const signs = squeeze(text).replace(CALCULATION, ''); // "5+3=8" is working, not the sign she must write
    return signs.includes(a) && !CMP.filter((c) => c !== a && c !== '=').some((c) => signs.includes(c));
  }
  if (/^[A-Za-z][A-Za-z\s'-]*$/.test(a)) return new RegExp(`\\b${escape(a)}\\b`, 'i').test(text);
  if (/[=+\-−×÷]/.test(a)) return squeeze(text).includes(squeeze(a));
  return false;
};

type Hinted = { answer: string; hint_zh?: string; hint_en?: string };

/** The item without any hint that gives its answer. */
export const withoutAnswerHints = <T extends Hinted>(it: T): T => {
  const { hint_zh, hint_en, ...rest } = it;
  return {
    ...rest,
    ...(hint_zh && !givesAnswer(hint_zh, it.answer) ? { hint_zh } : {}),
    ...(hint_en && !givesAnswer(hint_en, it.answer) ? { hint_en } : {}),
  } as T;
};
