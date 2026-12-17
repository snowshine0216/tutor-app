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
// fixes it in pencil, and only then is she asked about the next question. With printed options (F5) she first hears
// what the option she chose means; once the question is settled every option is gone through.
type Turn = { onPaper?: boolean; options?: boolean };

const herOption = (s: Subject) => (isEnglish(s)
  ? 'She picked one of the printed options: say what the option she chose means, in simple English. '
  : '她选的是一个印好的选项：先说说她选的这个选项是什么意思。');

export const allOptions = (s: Subject) => (isEnglish(s)
  ? 'Now go through every option one by one interactively: explain only ONE option per turn (read it as printed, say what it means and why it is or is not the answer, at most 2 short sentences), then stop and ask "Do you understand?" before moving to the next option. After the last option, say one thing to watch next time. '
  : '然后把每个选项逐个讲一遍：每轮只讲一个选项（照纸上读出来，说说它的意思、为什么选它或不选它，最多两句短句），停下来问她听懂了吗再讲下一个，最后说一个下次要注意的地方。');

export const afterWrong = (s: Subject, o: Turn = {}) => (isEnglish(s)
  ? 'In English, keep this turn to at most 2 short sentences (one point only): say what she answered, why it does not fit, and one thing to watch next time (use explain and hint; do not say the answer). '
    + (o.options ? herOption(s) : '')
    + 'Stop right there and ask "Do you understand?" and use Chinese only if she says no. Let her try again; do not just read the question again.'
    + (o.onPaper ? ' Only after she has fixed it, ask "Shall we do the next one?"; never stop silently.' : ' Wait for her new answer.')
  : '最多连续说两句短句（一次只讲一个点）：先说她的答案，再说为什么不对、下次要注意什么（用 explain 和 hint，不说答案）。' + (o.options ? herOption(s) : '')
    + '停下来问她听懂了吗，再请她改一改。不要只是把题再读一遍。'
    + (o.onPaper ? '等她改好以后再问“要做下一题吗？”，不要默默停下。' : '等她再答一次。'));

// Right after an earlier miss on an options question: praise, then every option (F5).
export const afterFixed = (s: Subject, o: Turn = {}) => (o.options ? (isEnglish(s) ? 'Praise her for fixing it. ' : '夸她改对了。') + allOptions(s) + askNext(s) : afterRight(s));

export const afterReveal = (s: Subject, o: Turn = {}) => (isEnglish(s)
  ? 'Gently tell her the answer and explain why, step by step, in English; Chinese only if she says she does not understand. '
  : '温柔地告诉她答案，一步一步讲清楚为什么。') + (o.options ? allOptions(s) : '') + askNext(s);

// F4 (D47): the boxes on the sheet (知识点总结, 解题方法提示) are taught first, like a teacher, before any question.
export const TEACH_FIRST = 'Before any question, teach every box in teach_first like a teacher, one box and one short point at a time (at most 2 short sentences per turn): read it exactly as printed '
  + '(English in English), say what it means in one simple sentence with one example, and stop to ask her one small question or "Do you understand?". '
  + 'Never skip the boxes and never go straight to the questions. Then: ';
