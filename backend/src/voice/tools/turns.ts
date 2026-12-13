// How the voice tutor takes turns after a question (pure text for tool results). English sheets are read and
// discussed in English first (B4); a wrong answer gets a reason and a point to watch, not a re-read (B5b); every
// finished question ends with "shall we go on?" instead of a silent stop (B5a).
import type { Subject } from '@tutor/shared';

const isEnglish = (s: Subject) => s === 'english';

export const READ_ENGLISH = 'Read each English question and its options aloud in English, exactly as printed; do not translate first. Use Chinese only if she says she does not understand. ';

export const askNext = (s: Subject) => (isEnglish(s)
  ? 'Then ask "Shall we do the next one?" and wait for her answer; never stop silently.'
  : '然后问她“要做下一题吗？”，等她回答再继续，不要默默停下。');

export const afterRight = (s: Subject) => (isEnglish(s) ? 'Praise her for something specific. ' : '具体地夸她。') + askNext(s);

// After a miss there is one next step: her new try (review #4). Practice checks that try itself; on a paper sheet she
// fixes it in pencil, and only then is she asked about the next question.
export const afterWrong = (s: Subject, o: { onPaper?: boolean } = {}) => (isEnglish(s)
  ? 'In English, say what she answered, why it does not fit and one thing to watch next time (use explain and hint; do not say the answer). '
    + 'Then ask "Do you understand?" and use Chinese only if she says no. Let her try again; do not just read the question again.'
    + (o.onPaper ? ' Only after she has fixed it, ask "Shall we do the next one?"; never stop silently.' : ' Wait for her new answer.')
  : '先说她的答案，再说为什么不对、下次要注意什么（用 explain 和 hint，不说答案），问她听懂了吗，再请她改一改。不要只是把题再读一遍。'
    + (o.onPaper ? '等她改好以后再问“要做下一题吗？”，不要默默停下。' : '等她再答一次。'));

export const afterReveal = (s: Subject) => (isEnglish(s)
  ? 'Gently tell her the answer and explain why, step by step, in English; Chinese only if she says she does not understand. '
  : '温柔地告诉她答案，一步一步讲清楚为什么。') + askNext(s);
