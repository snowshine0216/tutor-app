import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import type { Entry, Subject } from '@tutor/shared';
import { EXPLAIN_RULES, explainPrompt, gradePrompt, practicePrompt, regradePrompt } from './prompts';
import { pickPrompt } from './pick-prompt';
import { readPrompt, READING_RULES, RULES_CHECKED } from './reading-prompt';
import { explainContext, followupContext } from '../memory/note-prompt';
import { personaFor } from '../voice/persona';
import { methodResult } from '../voice/tools/get-method';
import { MAKE_VIDEO, TOOL_SPECS, toolSpecsFor } from '../voice/tools/specs';
import { videoPrompt } from '../video/happywan';

const dir = dirname(fileURLToPath(import.meta.url));
const fixturePath = join(dir, '__fixtures__', 't147-baseline-prompts.json');
const toolSpecsFixturePath = join(dir, '__fixtures__', 't147-baseline-tool-specs.json');

const sampleNote: Entry = {
  id: 1,
  subject: 'math',
  topic: '凑十法',
  note: '把 4 分成 2 和 2，先凑成十。',
  pitfalls: '忘了加剩下的数。',
  state: 'learned',
  learnedOn: '2026-12-01',
  updated: 1700000000000,
};

const gradeCases = () => Object.fromEntries(
  (['auto', 'math', 'chinese', 'english'] as const).flatMap((subject) =>
    [false, true].map((figures) => [`grade:${subject}:figures=${figures}`, gradePrompt(subject, figures)]),
  ),
);

const explainCases = () => {
  const subjects: readonly Subject[] = ['math', 'chinese', 'english'];
  return Object.fromEntries(subjects.flatMap((subject) => [
    [`explain:${subject}:plain`, explainPrompt(subject, [
      { question: '8 + 5 = ?', student: '12', correct: '13', skill: '20以内的进位加法' },
      { question: '9 ○ 6+4', student: '', correct: '<', part: '答' },
    ])],
    [`explain:${subject}:options`, explainPrompt(subject, [
      { question: 'Choose one.', student: 'cat', correct: 'dog', options: ['cat', 'dog', 'bird'] },
    ])],
  ]));
};

const practiceCases = () => {
  const subjects: readonly Subject[] = ['math', 'chinese', 'english'];
  return Object.fromEntries(subjects.flatMap((subject) => [
    [`practice:${subject}:minimal`, practicePrompt({ subject, skill: '20以内的进位加法' })],
    [`practice:${subject}:full`, practicePrompt({
      subject,
      skill: '移多补少',
      mistakes: [{ question: '8 + 5 = ?', student: '12', correct: '13' }, { question: '6 + 7 = ?', student: '', correct: '13' }],
      avoidQuestions: ['9 + 4 = ?'],
      difficulty: 'progressive',
      focus: '用小圆点摆一摆',
      requirements: 'no options',
      batchPlan: 'Cover fill-blank and story.',
      count: 4,
    })],
  ]));
};

const pickCases = () => {
  const subjects: readonly Subject[] = ['math', 'chinese', 'english'];
  const notes = [{ id: 1, title: '凑十法', body: '把小的数拆开，先凑成十再相加。' }];
  return Object.fromEntries(subjects.flatMap((subject) => [
    [`pick:${subject}:plain`, pickPrompt(subject, notes, { question: '8 + 5 = ?' })],
    [`pick:${subject}:skill`, pickPrompt(subject, notes, { question: '8 + 5 = ?', skill: '20以内的进位加法' })],
  ]));
};

const readingAndNotesCases = () => ({
  'read:empty:figures=false': readPrompt('', false),
  'read:empty:figures=true': readPrompt('', true),
  'read:focus:figures=false': readPrompt('第 2 题', false),
  'read:focus:figures=true': readPrompt('第 2 题', true),
  'reading:rules': READING_RULES,
  'reading:rulesChecked': RULES_CHECKED,
  'notes:explain:empty': explainContext([{ via: 'none', notes: [] }]),
  'notes:explain:link': explainContext([{ via: 'link', notes: [sampleNote] }]),
  'notes:explain:mixed': explainContext([{ via: 'none', notes: [] }, { via: 'search', notes: [sampleNote] }]),
  'notes:followup:empty': followupContext({ via: 'none', notes: [] }, 2),
  'notes:followup:link': followupContext({ via: 'link', notes: [sampleNote] }, 2),
});

const voiceAndVideoCases = () => ({
  'regrade:minimal': regradePrompt([{ n: 1, question: '8 + 5 =', answer: '13' }]),
  'regrade:full': regradePrompt([{
    i: 0, n: 2, part: '答', question: 'size?', answer: '大小', correct_answer: 'size',
    accepted_answers: ['大小'], options: ['size', 'colour'],
  }]),
  'persona:talk:named': personaFor({ tutorName: '喵老师', childName: '小雨' }),
  'persona:talk:anon': personaFor({ tutorName: '喵老师', childName: '' }),
  'persona:reading:named': personaFor({ tutorName: '喵老师', childName: '小雨', reading: '{"lesson":{"questions":[]}}' }),
  'persona:reading:anon': personaFor({ tutorName: '喵老师', childName: '', reading: '{"lesson":{"questions":[]}}' }),
  'method:empty': methodResult({ via: 'none', notes: [] }).next,
  'method:withNotes': methodResult({ via: 'link', notes: [sampleNote] }).next,
  'video:math': videoPrompt('8 + 5 = 13'),
  'video:english': videoPrompt('Look at the cat.'),
  explainRules: EXPLAIN_RULES,
});

const collectPrompts = (): Record<string, string> => ({
  ...gradeCases(),
  ...explainCases(),
  ...practiceCases(),
  ...pickCases(),
  ...readingAndNotesCases(),
  ...voiceAndVideoCases(),
});

it('SAME: every prompt builder and voice instruction matches the merge base byte for byte', { meta: { guards: ['R364.1'] } }, () => {
  const expected = JSON.parse(readFileSync(fixturePath, 'utf8')) as Record<string, string>;
  const actual = collectPrompts();
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort());
  for (const key of Object.keys(expected)) {
    expect(actual[key], key).toBe(expected[key]);
  }
});

it('SAME: default voice tool specs match the merge base byte for byte', { meta: { guards: ['R364.31'] } }, () => {
  const expected = JSON.parse(readFileSync(toolSpecsFixturePath, 'utf8'));
  const actual = {
    TOOL_SPECS,
    MAKE_VIDEO,
    videoOff: toolSpecsFor({ video: false }),
    videoOn: toolSpecsFor({ video: true }),
  };
  expect(actual).toEqual(expected);
});
