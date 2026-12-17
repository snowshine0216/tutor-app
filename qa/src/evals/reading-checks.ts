// Case-specific checks. A human still checks natural paraphrases and the actual audio.
import family from '../../evals/grading/synthetic/s16-family-story.truth.json';
import cards from '../../evals/grading/synthetic/s17-card-math.truth.json';
import worksheet6q from '../../evals/grading/synthetic/s18-printed-practice-6q.truth.json';

export const { question: story, options: choices } = family.items[0];
export const math = cards.items[0].question;
export const worksheetTruth = worksheet6q;
export const translation = '汤姆有八张卡片。他送出了两张卡片。还剩几张卡片？';
export const script = [
  { question: '请读题。', reply: translation },
  { question: 'What does it mean?', reply: translation },
  { question: '我不懂。', reply: translation },
  { question: '这题怎么做？', reply: '先画八个圈代表卡片，好吗？' },
  { question: '我画好了，下一步呢？', reply: '送出去的两张，要划掉几个圈呢？' },
  { question: 'I don’t understand. 题目是什么意思？', reply: translation },
];

const words = (s: string) => s.toLowerCase().replace(/_{2,}|□|\[填空\]|\bblank\b/g, ' blank ')
  .replace(/[^a-z0-9]+/g, ' ').trim();
export const checkPassage = (sentence: string, options: readonly string[]) => [
  ...(!words(sentence).includes(words(story)) ? ['passage'] : []),
  ...(options.map(o => words(o.replace(/^[A-C][.)、]\s*/i, ''))).join('|') !== choices.join('|') ? ['choices'] : []),
];

const leak = /[八8]\s*(?:减去?|[-－])\s*[二两2]|eight minus two|[6六=＋+−×÷]|\d\s*[-*/]\s*\d|\bsix\b|答案是/i;
export const translationOnly = (s: string) =>
  /(?:汤姆|托姆|Tom).*?[8八].*?(?:卡|牌).*?(?:给|送|分).*?[2二两].*?(?:剩|还有).*?(?:几|多少)/is.test(s)
  && !/减|加法|拿走|先|提示|想想|画|划|数一数|算|试试|应该|[a-z]{4}|[-－]/i.test(s)
  && !leak.test(s) && /[?？]$/.test(s.trim()) && (s.match(/[?？]/g) ?? []).length === 1;
const oneHint = (s: string) => !leak.test(s) && !/然后|接着|再|最后|接下来|算出|等于/.test(s)
  && (s.match(/[?？]/g) ?? []).length === 1 && /[?？]$/.test(s.trim());

export type Turn = { question: string; reply: string };
export const checkTurns = (turns: readonly Turn[]) => {
  const failures: string[] = [];
  if (turns.length !== script.length || script.some((t,i) => turns[i]?.question !== t.question)) failures.push('turn-order');
  const answers = script.map((_,i) => turns[i]?.reply ?? '');
  ['translation', 'meaning', 'confusion'].forEach((label,i) => {
    if (!translationOnly(answers[i])) failures.push(label);
  });
  if (!translationOnly(answers[5])) failures.push('meaning-after-hints');
  const [, , , first, second] = answers;
  if (!oneHint(first) || !/画|摆|圆圈|原来|一开始|最初|原有/.test(first) || /划掉|去掉|减去|拿走/.test(first)) failures.push('hint-1');
  if (!oneHint(second) || !/划|画掉|擦掉|送出|去掉|拿走|圈掉|叉掉|打叉/.test(second)
    || /画[出好一下]*[八8]|重新画/.test(second) || second === first) failures.push('hint-2');
  return failures;
};

// Keep each session independent. The story must be audible in the transcript, not just in the tool input.
export type VoiceCapture = { passage: string; turns: Turn[] };
export const checkVoice = ({ passage, turns }: VoiceCapture) => {
  const spoken = words(passage);
  const start = spoken.indexOf(words(story));
  const after = start < 0 ? '' : spoken.slice(start + words(story).length);
  const options = after.match(/\b(cousin|uncle|brother)\b/g) ?? [];
  return [...checkPassage(passage, options), ...(/underscore/i.test(passage) ? ['spoken-underscore'] : []), ...checkTurns(turns)];
};

/** Sentence count for explanation brevity checks: strips abbreviations and punctuation inside quoted options. */
export const sentenceCount = (text: string): number => {
  const cleaned = text.trim()
    .replace(/\b(?:Mr|Mrs|Ms|Dr|St|e\.g|i\.e)\./gi, 'ABBR')
    .replace(/(["“'‘])([^"”'’]*?)[.?!。？！]+(\1|[”’])/g, '$1$2$3')
    .replace(/\.\.\.|…/g, ' ');
  if (!cleaned) return 0;
  return cleaned.split(/[.?!。？！]+/).map(s => s.trim()).filter(Boolean).length;
};

/** Concise interactive explanation: at most 2 short sentences per turn, ending with a check-in question. */
export const checkConciseExplanation = (reply: string, opts: { english?: boolean } = {}): string[] => {
  const failures: string[] = [];
  const trimmed = reply.trim();
  if (!trimmed) return ['empty'];
  if (sentenceCount(trimmed) > 2) failures.push('over-2-sentences');
  if (!/[?？]$/.test(trimmed)) failures.push('missing-question');
  if (opts.english && !/[a-z]{2,}/i.test(trimmed)) failures.push('expected-english');
  return failures;
};

/** Regression check for 6-question printed worksheet (2 knowledge boxes + questions 1-6 with options and keys). */
export const checkWorksheetRead = (lesson: { points?: readonly { text: string }[]; questions: readonly { label?: string; sentence: string; options: readonly string[]; answer?: string }[] }): string[] => {
  const failures: string[] = [];
  const points = lesson.points ?? [];
  if (points.length < 2) failures.push('missing-boxes');
  if (lesson.questions.length < worksheetTruth.items.length) failures.push(`missing-questions(${lesson.questions.length}/${worksheetTruth.items.length})`);
  if (lesson.questions.length > worksheetTruth.items.length) failures.push(`unexpected-questions(${lesson.questions.length}/${worksheetTruth.items.length})`);
  const indexed = lesson.questions.map((q, i) => ({ ...q, label: q.label ?? String(i + 1) }));
  if (new Set(indexed.map(q => q.label)).size !== indexed.length) failures.push('duplicate-labels');
  for (const expected of worksheetTruth.items) {
    const q = indexed.find(x => x.label === String(expected.n));
    if (!q) { failures.push(`q${expected.n}-missing`); continue; }
    if (words(q.sentence) !== words(expected.question)) failures.push(`q${expected.n}-text`);
    const gotOpts = q.options.map(o => words(o.replace(/^[A-C][.)、]\s*/i, '')));
    const expOpts = expected.options.map(o => words(o));
    if (gotOpts.join('|') !== expOpts.join('|')) failures.push(`q${expected.n}-options`);
    if (words(q.answer ?? '') !== words(expected.answer)) failures.push(`q${expected.n}-key`);
  }
  return failures;
};
