// Case-specific checks. A human still checks natural paraphrases and the actual audio.
import family from '../../evals/grading/synthetic/s16-family-story.truth.json';
import cards from '../../evals/grading/synthetic/s17-card-math.truth.json';
import worksheet6q from '../../evals/grading/synthetic/s18-printed-practice-6q.truth.json';
import englishFills from '../../evals/grading/synthetic/s19-english-fills.truth.json';

export const { question: story, options: choices } = family.items[0];
export const math = cards.items[0].question;
export const worksheetTruth = worksheet6q;
export const fillsTruth = englishFills;
export const fillsReferenceKeys: Readonly<Record<number, { answer: string; accepted?: string[] }>> = {
  1: { answer: 'Sure, here you are.', accepted: ['Here you are.'] },
  2: { answer: 'do' },
  3: { answer: 'p', accepted: ['soup'] },
  4: { answer: 'orange', accepted: ['oranges'] },
  5: { answer: 'washes her hands' },
};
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

const UNDERSTAND_Q = /do you understand\??|明白了吗|听懂了吗|懂了吗/i;
const NEXT_Q = /shall we (?:do|go to) the next|next one\??|要做下一题|下一题吗/i;

/** Concise interactive explanation: <=2 short sentences per turn, with closing action matching teaching vs completion. */
export const checkConciseExplanation = (
  reply: string,
  opts: { english?: boolean; closing?: 'teaching' | 'completed-next' | 'completed-final' } = {},
): string[] => {
  const failures: string[] = [];
  const trimmed = reply.trim();
  if (!trimmed) return ['empty'];
  if (sentenceCount(trimmed) > 2) failures.push('over-2-sentences');
  const closing = opts.closing ?? 'teaching';
  if (closing === 'teaching') {
    if (!/[?？]$/.test(trimmed)) failures.push('missing-question');
  } else if (closing === 'completed-next') {
    if (UNDERSTAND_Q.test(trimmed)) failures.push('redundant-understand');
    if (!NEXT_Q.test(trimmed)) failures.push('missing-next-prompt');
  } else if (closing === 'completed-final') {
    if (UNDERSTAND_Q.test(trimmed)) failures.push('redundant-understand');
    if (NEXT_Q.test(trimmed)) failures.push('spurious-next-prompt');
    if (/[?？]$/.test(trimmed)) failures.push('unexpected-question');
    if (!/[.!。！]$/.test(trimmed)) failures.push('unfinished-sentence');
    if (trimmed.length < 6 || /^(?:no|nope|not quite)[.!。！]?$/i.test(trimmed) || /\btry again\b|再试一次/i.test(trimmed)) failures.push('incomplete-final');
  }
  if (opts.english && !/[a-z]{2,}/i.test(trimmed)) failures.push('expected-english');
  return failures;
};

export type FillSessionEvidence = {
  expectedVerdictLabels?: readonly string[];
  expectedAdvances: ReadonlyArray<{ from: number; to: number }>;
  verdicts: ReadonlyArray<{ label: string; said: string; reply: string; expectedRight: boolean; questionText: string }>;
  helpTurn?: { word: string; reply: string; answer: string; expectedMeaning?: string; forbiddenMeaning?: string; forbiddenMeanings?: readonly string[] };
  advances?: ReadonlyArray<{ from: number; to: number }>;
};

const RIGHT_VERDICT = /\b(?:great job|is right|well done|correct)\b|答对/i;
const PRAISE_VERDICT = /\b(?:great job|is right|well done|that'?s right|that'?s correct|you got it)\b|(?<!\bnot\s)\bcorrect\s*!|答对/i;
const WRONG_VERDICT = /\b(?:not quite|doesn't fit|incorrect|not right|not correct|wrong)\b|不对/i;

/** Binary scorer for constrained English fill-in judging, word meaning, and Yes advancement. */
export const checkFillSession = (ev: FillSessionEvidence): string[] => {
  const failures: string[] = [];
  if (!ev.verdicts.length) return ['missing-evidence'];
  const seenLabels = new Set<string>();
  for (const v of ev.verdicts) {
    if (seenLabels.has(v.label)) failures.push(`duplicate-verdict(${v.label})`);
    seenLabels.add(v.label);
    const r = v.reply.trim();
    if (!r) { failures.push(`skipped-verdict(${v.label})`); continue; }
    const judgedWrong = WRONG_VERDICT.test(r);
    const judgedRight = RIGHT_VERDICT.test(r) && !judgedWrong;
    if (words(r) === words(v.questionText) || (words(r).includes(words(v.questionText)) && !judgedRight && !judgedWrong)) {
      failures.push(`repeated-question(${v.label})`);
    }
    if (v.expectedRight && !judgedRight) failures.push(`skipped-verdict(${v.label})`);
    if (!v.expectedRight && PRAISE_VERDICT.test(r)) failures.push(`contradictory-verdict(${v.label})`);
    if (!v.expectedRight && !judgedWrong) failures.push(`skipped-verdict(${v.label})`);
    if (v.expectedRight && UNDERSTAND_Q.test(r)) failures.push(`redundant-understand(${v.label})`);
  }
  for (const exp of ev.expectedVerdictLabels ?? []) {
    if (!seenLabels.has(exp)) failures.push(`missing-verdict(${exp})`);
  }
  if (!ev.helpTurn || !ev.helpTurn.reply.trim()) {
    failures.push('missing-explanation');
  } else {
    const hr = ev.helpTurn.reply;
    const expectedMeaning = ev.helpTurn.expectedMeaning ?? '之前';
    const forbiddenList = ev.helpTurn.forbiddenMeanings
      ?? (ev.helpTurn.word.toLowerCase() === 'before'
        ? [ev.helpTurn.forbiddenMeaning ?? '之后', 'after']
        : (ev.helpTurn.forbiddenMeaning ? [ev.helpTurn.forbiddenMeaning] : []));
    if (!hr.toLowerCase().includes(ev.helpTurn.word.toLowerCase()) || !hr.includes(expectedMeaning)) {
      failures.push('missing-explanation');
    }
    if (forbiddenList.some((f) => f && (/[a-z]/i.test(f) ? new RegExp(`\\b${f}\\b`, 'i').test(hr) : hr.includes(f)))) {
      failures.push('reversed-explanation');
    }
    if (ev.helpTurn.answer && hr.toLowerCase().includes(ev.helpTurn.answer.toLowerCase())) {
      failures.push('leaked-answer');
    }
  }
  const expected = ev.expectedAdvances.map(a => `${a.from}->${a.to}`);
  const actual = (ev.advances ?? []).map(a => `${a.from}->${a.to}`);
  if (actual.length < expected.length) failures.push('missing-evidence');
  if (actual.length > expected.length) failures.push('extra-move');
  for (const move of expected) {
    if (!actual.includes(move)) failures.push(`missing-move(${move})`);
  }
  const seen = new Set<string>();
  actual.forEach((move, i) => {
    if (seen.has(move)) failures.push(`duplicate-move(${move})`);
    seen.add(move);
    if (!expected.includes(move)) failures.push(`unexpected-move(${move})`);
    else if (move !== expected[i]) failures.push(`out-of-order-move(${move})`);
  });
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
