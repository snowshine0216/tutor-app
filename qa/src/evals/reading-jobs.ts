import notesPage from '../../fixtures/replies/read-notes-page.json';
import { notesPageFailures } from './notes-page';
import passages from '../../fixtures/replies/read-passages.json';
import portrait from '../../evals/grading/synthetic/s21-two-passages.truth.json';
import { readFileSync } from 'node:fs';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { readLesson } from '../../../backend/src/brain/reading';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainDeps } from '../../../backend/src/brain/call';
import { spokenQuestion } from '../../../web/src/reading/steps';
import { checkPassage, checkMathOpening, checkWorksheetRead, translationOnly, story, choices, math, translation, worksheetTruth } from './reading-checks';

const photo = (name: string) => ({
  mime: 'image/png',
  base64: readFileSync(new URL(`../../evals/grading/synthetic/${name}.png`, import.meta.url)).toString('base64'),
});

// Handwritten controls exercise the photo reading and grading paths without claiming a model recognized a photo.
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
  ...[passages.reply, notesPage.reply, notesPage.reply].map(reply => JSON.stringify(reply)),
]);

export const readingJobs = async (deps: BrainDeps) => {
  const image = photo('s16-family-story');
  const reading = await readLesson(deps, image, '第10题');
  const q = reading.questions.find(x => x.label === '10');
  const graded = await gradePhoto(deps, { image, subject:'auto' });
  const gradedQ = graded.items.find(x => x.n === 10);
  const lesson = await readLesson(deps, photo('s17-card-math'), '');
  const talkMath = await gradePhoto(deps, {image:photo('s17-card-math'),subject:'auto'});
  const first = lesson.questions[0];
  const spokenMath = spokenQuestion(first, lesson.subject);
  const sheet6 = await readLesson(deps, photo('s18-printed-practice-6q'), '');
  const pair = await readLesson(deps, photo('s21-two-passages'), '');
  const complete = pair.questions.length === portrait.items.length && portrait.items.every((item, index) =>
    pair.questions[index]?.label === String(item.n) &&
    pair.questions[index]?.sentence.replace(/\s+/g, ' ').trim() === item.question);
  const failures = {
    reading: [
      ...checkPassage(q?.sentence ?? '', q?.options ?? []),
      ...(q && spokenQuestion(q).startsWith(q.sentence) ? [] : ['read-aloud']),
      ...await notesPageFailures(deps, photo('../../../fixtures/images/notes-page')),
    ],
    grade: [
      ...checkPassage(gradedQ?.question ?? '', gradedQ?.options ?? []),
      ...(talkMath.subject === 'math' ? [] : ['math-subject']),
      ...(translationOnly(talkMath.items[0]?.translation ?? '') ? [] : ['math-translation']),
    ],
    math: [...(lesson.subject === 'math' && first.answer === '6' ? [] : ['classification-or-key']), ...checkMathOpening(spokenMath)],
    worksheet: [...checkWorksheetRead(sheet6), ...(complete ? [] : ['missing-or-altered-passage'])],
  };
  return { failures, talkMath, reading:q?.sentence, spokenMath, sheet6: { points: sheet6.points?.length ?? 0, count: sheet6.questions.length } };
};
