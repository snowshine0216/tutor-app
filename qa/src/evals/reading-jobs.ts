import contextual from '../../fixtures/replies/read-context.json';
import notesPage from '../../fixtures/replies/read-notes-page.json';
import { notesPageFailures } from './notes-page';
import passages from '../../fixtures/replies/read-passages.json';
import portrait from '../../evals/grading/synthetic/s21-two-passages.truth.json';
import { readFileSync } from 'node:fs';
import { checkReadingRepairs, evidenceReading } from './reading-repair';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { readLesson, askLesson } from '../../../backend/src/brain/reading';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainDeps } from '../../../backend/src/brain/call';
import { newSheet, sheetText } from '../../../backend/src/voice/tools/sheet';
import { readingKit } from '../../../backend/src/voice/tools/reading';
import { spokenQuestion } from '../../../web/src/reading/steps';
import { checkConciseExplanation, checkFillSession, checkPassage, checkTurns, checkWorksheetRead, translationOnly, story, choices, math, script, translation, worksheetTruth, fillsTruth, fillsReferenceKeys, type Turn } from './reading-checks';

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
  JSON.stringify({ reply: "Grandpa is a he, not I, so the answer is 'No, he isn't.' Do you understand?" }),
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
  const fillKit = readingKit(fillsLesson, { autoNext: false, onAnswer: (n, a) => fillAnswers.push([n, a]) });
  const turnText = (r: ReturnType<typeof fillKit.resolveTurn>) => (r.kind === 'reply' || r.kind === 'advance' ? r.speak : '');
  const t1 = fillKit.resolveTurn('我觉得是 Sure, here you are', 1, '');
  const r1 = turnText(t1);
  const adv1 = fillKit.resolveTurn('Yes', 1, r1);
  const t2 = fillKit.resolveTurn('Do', 2, '');
  const r2 = turnText(t2);
  const t3 = fillKit.resolveTurn('P 对吗', 3, '');
  const r3 = turnText(t3);
  const t4 = fillKit.resolveTurn('Orange', 4, '');
  const r4 = turnText(t4);
  const adv4 = fillKit.resolveTurn('Yes', 4, r4);
  const help5 = turnText(fillKit.resolveTurn('before 是什么意思', 5, ''));
  const t5Final = fillKit.resolveTurn('washes her hands', 5, '');
  const r5Final = turnText(t5Final);
  const fillFailures = [
    ...checkFillSession({
      expectedVerdictLabels: ['1', '2', '3', '4', '5'],
      expectedAdvances: [{ from: 1, to: 2 }, { from: 4, to: 5 }],
      verdicts: [
        { label: '1', said: 'Sure, here you are', reply: r1, expectedRight: true, questionText: fillsLesson.questions[0]?.sentence ?? '' },
        { label: '2', said: 'Do', reply: r2, expectedRight: true, questionText: fillsLesson.questions[1]?.sentence ?? '' },
        { label: '3', said: 'P 对吗', reply: r3, expectedRight: true, questionText: fillsLesson.questions[2]?.sentence ?? '' },
        { label: '4', said: 'Orange', reply: r4, expectedRight: true, questionText: fillsLesson.questions[3]?.sentence ?? '' },
        { label: '5', said: 'washes her hands', reply: r5Final, expectedRight: true, questionText: fillsLesson.questions[4]?.sentence ?? '' },
      ],
      helpTurn: { word: 'before', reply: help5, answer: 'washes her hands', expectedMeaning: '之前', forbiddenMeaning: '之后' },
      advances: [
        ...(adv1.kind === 'advance' ? [{ from: 1, to: adv1.nextN }] : []),
        ...(adv4.kind === 'advance' ? [{ from: 4, to: adv4.nextN }] : []),
      ],
    }),
    ...(fillAnswers.some(([, a]) => /^yes$/i.test(a.trim())) ? ['yes-recorded-as-answer'] : []),
    ...checkConciseExplanation(r1, { english: true, closing: 'completed-next' }),
    ...checkConciseExplanation(r5Final, { english: true, closing: 'completed-final' }),
  ];
  const repairLesson = await readLesson(deps, photo('s20-reading-answer-evidence'), '');
  const repairEvidence = checkReadingRepairs(repairLesson);
  const pair = await readLesson(deps, photo('s21-two-passages'), '');
  const complete = pair.questions.length === portrait.items.length && portrait.items.every((item, index) =>
    pair.questions[index]?.label === String(item.n) &&
    pair.questions[index]?.sentence.replace(/\s+/g, ' ').trim() === item.question);
  const context = await readLesson(deps, photo('s22-context'), '');
  const responses = ['Kind.', 'Sure, here you are, 对吗？', 'He likes chicken dumplings and corn.', 'I have ten fingers.', 'Bandage.'];
  const missed = responses.flatMap((answer, i) => {
    const turn = readingKit(context).resolveTurn(answer, i + 1);
    return context.questions[i]?.label === contextual.reply.visibleLabels[i] && turn.kind === 'reply' && /Great job/.test(turn.speak)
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
    explanation: checkConciseExplanation(explanation, { english: true }),
  };
  return { failures, repairEvidence, turns, talkMath, reading:q?.sentence, talk:talk?.question, sheet6: { points: sheet6.points?.length ?? 0, count: sheet6.questions.length }, explanation };
};
