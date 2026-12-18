import { readFileSync } from 'node:fs';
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
]);

export const readingJobs = async (deps: BrainDeps) => {
  const image = photo('s16-family-story');
  const reading = await readLesson(deps, image, '第10题', '');
  const q = reading.questions.find(x => x.label === '10');
  const graded = await gradePhoto(deps, { image, subject:'auto' });
  const talk = sheetText(newSheet(graded), 10).questions[0];
  const lesson = await readLesson(deps, photo('s17-card-math'), '', '');
  const talkMath = await gradePhoto(deps, {image:photo('s17-card-math'),subject:'auto'});
  const first = lesson.questions[0];
  const turns: Turn[] = [{ question:script[0].question, reply:spokenQuestion(first, lesson.subject) }];
  for (const { question } of script.slice(1)) {
    const { reply } = await askLesson(deps, { lesson, turns:turns.slice(1) }, question, '', first.n);
    turns.push({ question, reply });
  }
  const sheet6 = await readLesson(deps, photo('s18-printed-practice-6q'), '', '');
  const q5 = sheet6.questions.find(x => x.label === '5') ?? sheet6.questions[4];
  const explanation = q5 ? (await askLesson(deps, { lesson: sheet6, turns: [] }, 'Yes, I am', '', q5.n)).reply : '';
  const fillsLesson = await readLesson(deps, photo('s19-english-fills'), '', '');
  const fillKit = readingKit(fillsLesson, { autoNext: false });
  const r1 = fillKit.directAnswer?.('我觉得是 Sure, here you are', 1) ?? '';
  const adv1 = fillKit.autoAdvance?.('Yes', 1, r1);
  const r2 = fillKit.directAnswer?.('Do', 2) ?? '';
  const r3 = fillKit.directAnswer?.('P 对吗', 3) ?? '';
  const r4 = fillKit.directAnswer?.('Orange', 4) ?? '';
  const adv4 = fillKit.autoAdvance?.('Yes', 4, r4);
  const help5 = fillKit.guide?.('before 是什么意思', 5) ?? '';
  const r5Final = fillKit.directAnswer?.('washes her hands', 5) ?? '';
  const fillFailures = [
    ...checkFillSession({
      expectedVerdictLabels: ['1', '2', '3', '4'],
      expectedMoves: 2,
      verdicts: [
        { label: '1', said: 'Sure, here you are', reply: r1, expectedRight: true, questionText: fillsLesson.questions[0]?.sentence ?? '' },
        { label: '2', said: 'Do', reply: r2, expectedRight: true, questionText: fillsLesson.questions[1]?.sentence ?? '' },
        { label: '3', said: 'P 对吗', reply: r3, expectedRight: true, questionText: fillsLesson.questions[2]?.sentence ?? '' },
        { label: '4', said: 'Orange', reply: r4, expectedRight: true, questionText: fillsLesson.questions[3]?.sentence ?? '' },
      ],
      helpTurn: { word: 'before', reply: help5, answer: 'washes her hands', expectedMeaning: '之前', forbiddenMeaning: '之后' },
      advances: [
        ...(adv1 ? [{ from: 1, to: adv1.nextN, expectedTo: 2 }] : []),
        ...(adv4 ? [{ from: 4, to: adv4.nextN, expectedTo: 5 }] : []),
      ],
    }),
    ...checkConciseExplanation(r1, { english: true, closing: 'completed-next' }),
    ...checkConciseExplanation(r5Final, { english: true, closing: 'completed-final' }),
  ];
  const failures = {
    reading: [
      ...checkPassage(q?.sentence ?? '', q?.options ?? []),
      ...(q && spokenQuestion(q).startsWith(q.sentence) ? [] : ['read-aloud']),
      ...fillFailures,
    ],
    talk: [
      ...checkPassage(talk?.question ?? '', talk?.options ?? []),
      ...(talkMath.subject === 'math' ? [] : ['math-subject']),
      ...(translationOnly(talkMath.items[0]?.translation ?? '') ? [] : ['math-translation']),
    ],
    math: [...(lesson.subject === 'math' && first.answer === '6' ? [] : ['classification-or-key']), ...checkTurns(turns)],
    worksheet: checkWorksheetRead(sheet6),
    explanation: checkConciseExplanation(explanation, { english: true }),
  };
  return { failures, turns, talkMath, reading:q?.sentence, talk:talk?.question, sheet6: { points: sheet6.points?.length ?? 0, count: sheet6.questions.length }, explanation };
};
