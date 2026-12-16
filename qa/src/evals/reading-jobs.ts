import { readFileSync } from 'node:fs';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { readLesson, askLesson } from '../../../backend/src/brain/reading';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainDeps } from '../../../backend/src/brain/call';
import { newSheet, sheetText } from '../../../backend/src/voice/tools/sheet';
import { spokenQuestion } from '../../../web/src/reading/steps';
import { checkPassage, checkTurns, translationOnly, story, choices, math, script, translation, type Turn } from './reading-checks';

const photo = (name: string) => ({
  mime: 'image/png',
  base64: readFileSync(new URL(`../../evals/grading/synthetic/${name}.png`, import.meta.url)).toString('base64'),
});

// Handwritten controls exercise the application and scorer without claiming a model recognized a photo.
export const scripted = () => fakeProvider([
  JSON.stringify({subject:'english', label:'10', sentence:story, options:choices, answer:'cousin', kind:'choose',
    keywords:[{word:'son',meaning:'儿子'}], meaning:'丹是我的什么人？', prompt:'你选哪个？'}),
  JSON.stringify({subject:'english',title:'My family',items:[{n:10,question:story,options:choices,
    student_answer:'cousin',correct_answer:'cousin',is_correct:true,check:{kind:'none'}}]}),
  JSON.stringify({subject:'math',sentence:math,meaning:translation,prompt:'你能试试吗？',check:{kind:'arith',expr:'8-2'}}),
  JSON.stringify({subject:'english',title:'Cards',items:[{n:1,question:math,translation,student_answer:'',
    correct_answer:'6',is_correct:false,check:{kind:'arith',expr:'8-2'}}]}),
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
  const failures = {
    reading: [
      ...checkPassage(q?.sentence ?? '', q?.options ?? []),
      ...(q && spokenQuestion(q).startsWith(q.sentence) ? [] : ['read-aloud']),
    ],
    talk: [
      ...checkPassage(talk?.question ?? '', talk?.options ?? []),
      ...(talkMath.subject === 'math' ? [] : ['math-subject']),
      ...(translationOnly(talkMath.items[0]?.translation ?? '') ? [] : ['math-translation']),
    ],
    math: [...(lesson.subject === 'math' && first.answer === '6' ? [] : ['classification-or-key']), ...checkTurns(turns)],
  };
  return { failures, turns, talkMath, reading:q?.sentence, talk:talk?.question };
};
