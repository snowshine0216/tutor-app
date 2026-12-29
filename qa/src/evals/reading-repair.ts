import { parseLesson, type KeyedLesson } from '../../../backend/src/brain/reading';
import { readingKit } from '../../../backend/src/voice/tools/reading';
import { assessReadingAnswer } from '../../../shared/src/reading-check';
import evidenceSheet from '../../evals/grading/synthetic/s20-reading-answer-evidence.truth.json';

const evidenceKeys = [
  { answer: 'I do', accepted: ['Yes, I do.'] },
  { answer: 'fish and corn', accepted: ['fish'] }, // deliberately faulty model variant
  { answer: 'She washes her hands.', accepted: ['wash her hands'] },
];
export const evidenceReading = {
  subject: 'english', questions: evidenceSheet.items.map((it, i) => ({
    sentence: it.question, kind: 'fill', ...evidenceKeys[i], options: [], meaning: '试着回答这道题。', prompt: '你能试试吗？',
  })),
};

/** Counterexamples use expected behavior independent of extracted keys and reported transitions. */
type ReadingTurn = ReturnType<ReturnType<typeof readingKit>['resolveTurn']>;
const spoken = (turn?: ReadingTurn) => turn && 'speak' in turn ? turn.speak : '';

export const checkReadingRepairs = (lesson: KeyedLesson) => {
  const failures: string[] = [];
  const answers: Array<{ n: number; text: string }> = [];
  const helps: number[] = [];
  const kit = readingKit(lesson, { judgeAnswers: true, onAnswer: (n, text) => { answers.push({ n, text }); }, onHelp: n => { helps.push(n); } });
  const turns: Array<{ said: string; focus: number; result: ReturnType<typeof kit.resolveTurn> }> = [];
  const turn = (said: string, focus: number) => {
    const result = kit.resolveTurn(said, focus, spoken(turns.at(-1)?.result));
    turns.push({ said, focus, result });
    kit.noteAudioDone();
    return result;
  };
  const right = (result: ReadingTurn) => /great job|is right|答对/i.test(spoken(result));
  const first = turn('Yes, I do.', 1);
  if (!right(first)) failures.push('two-word-dialogue-unchecked');
  const beforeNav = answers.length;
  const next = turn('Yes, please.', 1);
  if (next.kind !== 'advance' || next.nextN !== 2) failures.push('polite-confirmation-stalled');
  if (answers.length !== beforeNav) failures.push('navigation-graded');
  const repeat = turn('Repeat please', 2);
  if (repeat.kind !== 'reply' || !repeat.speak.includes(lesson.questions[1]?.sentence ?? 'missing')) failures.push('reread-missing');
  if (answers.length !== beforeNav) failures.push('reread-graded');
  const incomplete = assessReadingAnswer(lesson.questions[1], 'fish');
  if (incomplete.kind === 'verdict' && incomplete.verdict.right) failures.push('incomplete-set-credited');
  if (!right(turn('fish and corn', 2))) failures.push('complete-set-unchecked');
  turn('before 是什么意思', 2);
  const beforeRetry = answers.length;
  const retry = turn('Yes.', 2);
  if (retry.kind === 'advance' || answers.length !== beforeRetry) failures.push('help-kept-stale-next');
  if (helps.length !== 1 || helps[0] !== 2) failures.push('help-not-recorded-once');
  if (!right(turn('fish and corn', 2))) failures.push('retry-answer-unchecked');
  const next3 = turn('Yes, next one.', 2);
  if (next3.kind !== 'advance' || next3.nextN !== 3) failures.push('explicit-polite-next-stalled');
  if (!right(turn('wash her hands', 3))) failures.push('short-predicate-rejected');
  // Fault injection: a key for a different person must not become authority merely by occurring in the passage.
  for (const [sentence, answer, said] of [
    ['Do you like apples? Yes, I ____.', 'does', 'Do'],
    ['Mia likes oranges. Ben likes apples. What fruit does Mia like? ____', 'apples', 'oranges'],
    ['Mia likes apples, not oranges. What fruit does Mia like? ____', 'oranges', 'apples'],
    ['Lucy puts on her coat. What does Lucy do? ____', 'puts', 'put on her coat'],
    ['Lucy washes her hands before dinner and brushes her teeth after dinner. What does Lucy do after dinner? ____', 'She washes her hands.', 'brush her teeth'],
    ['Lucy washes her hands and brushes her teeth. What does Lucy do? ____', 'She washes her hands.', 'wash her hands'],
  ]) {
    const faulty = parseLesson(JSON.stringify({ subject: 'english', questions: [{ sentence, answer, kind: 'fill', options: [], meaning: '练习。', prompt: '试试？' }] }));
    const result = assessReadingAnswer(faulty.questions[0], said);
    if (result.kind === 'verdict') failures.push('unsupported-key-graded');
  }
  return { failures, turns, answers, helps };
};
