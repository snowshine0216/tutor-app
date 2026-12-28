import contextual from '../../fixtures/replies/read-context.json';
import notesPage from '../../fixtures/replies/read-notes-page.json';
import { notesPageFailures } from './notes-page';
import passages from '../../fixtures/replies/read-passages.json';
import portrait from '../../evals/grading/synthetic/s21-two-passages.truth.json';
import { readFileSync } from 'node:fs';
import { evidenceReading } from './reading-repair';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { readLesson, askLesson } from '../../../backend/src/brain/reading';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainDeps } from '../../../backend/src/brain/call';
import { newSheet, sheetText } from '../../../backend/src/voice/tools/sheet';
import { readingKit } from '../../../backend/src/voice/tools/reading';
import { spokenQuestion } from '../../../web/src/reading/steps';
import { checkWordHelp } from './word-help';
import { checkPassage, checkTurns, checkWorksheetRead, translationOnly, story, choices, math, script, translation, worksheetTruth, fillsTruth, fillsReferenceKeys, type Turn } from './reading-checks';

const photo = (name: string) => ({
  mime: 'image/png',
  base64: readFileSync(new URL(`../../evals/grading/synthetic/${name}.png`, import.meta.url)).toString('base64'),
});

// Handwritten controls exercise the application and scorer without claiming a model recognized a photo.
export const scripted = () => fakeProvider([
  JSON.stringify({subject:'english', label:'10', sentence:story, options:choices, answer:'cousin', kind:'choose',
    meaning:'丹是我的什么人？', prompt:'你选哪个？'}),
  JSON.stringify({subject:'english',title:'My family',items:[{n:10,question:story,options:choices,
    student_answer:'cousin',correct_answer:'cousin',is_correct:true,check:{kind:'none'}}]}),
  JSON.stringify({subject:'math',sentence:math,meaning:translation,prompt:'你能试试吗？',check:{kind:'arith',expr:'8-2'}}),
  JSON.stringify({subject:'english',title:'Cards',items:[{n:1,question:math,translation,student_answer:'',
    correct_answer:'6',is_correct:false,check:{kind:'arith',expr:'8-2'}}]}),
  JSON.stringify({
    subject: 'english',
    points: worksheetTruth.notes.map(text => ({ text, explain: '先记住这个小规律。' })),
    questions: worksheetTruth.items.map(it => ({
      label: String(it.n), kind: 'choose', sentence: it.question, options: it.options,
      meaning: `第${it.n}题选词填空。`, prompt: '你选哪一个？', answer: it.answer, check: { kind: 'none' },
    })),
  }),
  JSON.stringify({
    subject: 'english',
    points: [],
    questions: fillsTruth.items.map((it) => {
      const ref = fillsReferenceKeys[it.n] ?? { answer: '' };
      return {
        label: String(it.n),
        kind: 'fill',
        sentence: it.question,
        options: [],
        meaning: `第${it.n}题英文填空。`,
        prompt: '请回答？',
        answer: ref.answer,
        accepted: ref.accepted ?? [],
        evidence: it.question,
        check: { kind: 'none' },
      };
    }),
  }),
  ...[evidenceReading, passages.reply, contextual.reply, notesPage.reply, notesPage.reply].map(reply => JSON.stringify(reply)),
]);

const WRITE = "Okay, write it down! We'll check when the page is done.";
const CHECK = "Let's finish this page first, then check it together, okay?";

const checkNeutralFills = (lesson: Parameters<typeof readingKit>[0], saved: Array<[number, string]>) => {
  const kit = readingKit(lesson, { autoNext: true, onAnswer: (n, a) => saved.push([n, a]) });
  const writeNext = WRITE + ' Shall we look at the next question?';
  const cases = [
    [1, '我觉得是 Sure, here you are', writeNext], [2, 'Do', writeNext], [3, 'P 对吗', CHECK],
    [3, 'p', writeNext], [3, 'x', writeNext], [4, 'Orange', writeNext], [5, 'washes her hands', WRITE],
  ] as const;
  const actual = cases.map(([n, words]) => kit.resolveTurn(words, n));
  const help = kit.resolveTurn('before 是什么意思', 5);
  const move = kit.resolveTurn('5，下一题', 4);
  return [
    ...cases.flatMap(([n, , expected], i) => actual[i].kind === 'reply' && 'speak' in actual[i] && actual[i].speak === expected ? [] : ['fill-reply-' + n]),
    ...checkWordHelp({ word: 'before', reply: help.kind === 'reply' ? help.speak : '', answer: 'washes her hands' }),
    ...(move.kind === 'advance' && move.nextN === 5 ? [] : ['answer-next']),
    ...(saved.length ? ['saved-reading-answers'] : []),
  ];
};

const checkContextualReading = (lesson: Parameters<typeof readingKit>[0]) => {
  const kit = readingKit(lesson);
  const words = ['Yes, I do.', 'fish', 'fish and corn', 'wash her hands'];
  const turns = words.map((said, i) => kit.resolveTurn(said, [1, 2, 2, 3][i]));
  const again = ['Repeat please', '再说一遍'].map((said) => kit.resolveTurn(said, 2));
  const move = kit.resolveTurn('fish，下一题', 2);
  return { turns, move, failures: [
    ...(turns.every(turn => turn.kind === 'reply' && turn.speak === WRITE) ? [] : ['contextual-acknowledgment']),
    ...(again.every(turn => turn.kind === 'reply' && turn.speak.includes(lesson.questions[1]!.sentence)) ? [] : ['reread-missing']),
    ...(move.kind === 'advance' && move.nextN === 3 ? [] : ['contextual-next']),
  ] };
};

export const readingJobs = async (deps: BrainDeps) => {
  const image = photo('s16-family-story');
  const reading = await readLesson(deps, image, '第10题');
  const q = reading.questions.find(x => x.label === '10');
  const graded = await gradePhoto(deps, { image, subject:'auto' });
  const talk = sheetText(newSheet(graded), 10).questions[0];
  const lesson = await readLesson(deps, photo('s17-card-math'), '');
  const talkMath = await gradePhoto(deps, {image:photo('s17-card-math'),subject:'auto'});
  const first = lesson.questions[0];
  const turns: Turn[] = [{ question:script[0].question, reply:spokenQuestion(first, lesson.subject) }];
  for (const { question } of script.slice(1)) {
    const { reply } = await askLesson(deps, { lesson, turns:turns.slice(1) }, question, async () => '', first.n);
    turns.push({ question, reply });
  }
  const sheet6 = await readLesson(deps, photo('s18-printed-practice-6q'), '');
  const q5 = sheet6.questions.find(x => x.label === '5') ?? sheet6.questions[4];
  const explanation = q5 ? (await askLesson(deps, { lesson: sheet6, turns: [] }, 'Yes, I am', async () => '', q5.n)).reply : '';
  const fillsLesson = await readLesson(deps, photo('s19-english-fills'), '');
  const fillAnswers: Array<[number, string]> = [];
  const fillFailures = checkNeutralFills(fillsLesson, fillAnswers);
  const repairLesson = await readLesson(deps, photo('s20-reading-answer-evidence'), '');
  const repairEvidence = checkContextualReading(repairLesson);
  const pair = await readLesson(deps, photo('s21-two-passages'), '');
  const complete = pair.questions.length === portrait.items.length && portrait.items.every((item, index) =>
    pair.questions[index]?.label === String(item.n) &&
    pair.questions[index]?.sentence.replace(/\s+/g, ' ').trim() === item.question);
  const context = await readLesson(deps, photo('s22-context'), '');
  const responses = ['Kind.', 'Sure, here you are, 对吗？', 'He likes chicken dumplings and corn.', 'I have ten fingers.', 'Bandage.'];
  const missed = responses.flatMap((answer, i) => {
    const turn = readingKit(context).resolveTurn(answer, i + 1);
    return context.questions[i]?.label === contextual.reply.visibleLabels[i] && turn.kind === 'reply' && turn.speak === (i === 1 ? CHECK : WRITE)
      ? [] : ['contextual-reply-' + (i + 1)];
  });
  const failures = {
    reading: [
      ...checkPassage(q?.sentence ?? '', q?.options ?? []),
      ...(q && spokenQuestion(q).startsWith(q.sentence) ? [] : ['read-aloud']),
      ...fillFailures,
      ...missed,
      ...repairEvidence.failures, ...await notesPageFailures(deps, photo('../../../fixtures/images/notes-page')),
    ],
    talk: [
      ...checkPassage(talk?.question ?? '', talk?.options ?? []),
      ...(talkMath.subject === 'math' ? [] : ['math-subject']),
      ...(translationOnly(talkMath.items[0]?.translation ?? '') ? [] : ['math-translation']),
    ],
    math: [...(lesson.subject === 'math' && first.answer === '6' ? [] : ['classification-or-key']), ...checkTurns(turns)],
    worksheet: [...checkWorksheetRead(sheet6), ...(complete ? [] : ['missing-or-altered-passage'])],
    explanation: explanation === WRITE ? [] : ['answer-acknowledgment'],
  };
  return { failures, repairEvidence, turns, talkMath, reading:q?.sentence, talk:talk?.question, sheet6: { points: sheet6.points?.length ?? 0, count: sheet6.questions.length }, explanation };
};
