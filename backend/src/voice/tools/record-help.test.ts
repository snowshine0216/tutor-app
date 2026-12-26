import { expect, it } from 'vitest';
import type { PracticeSet } from '../../brain/practice';
import { call } from './get-method-fixtures';
import { makeTools } from './runner';

const zuCi = {
  ok: true as const,
  sheet: {
    worksheetId: 'w-zu', subject: 'chinese' as const, title: '组词', skipped: [] as string[],
    items: [{ question: '组词：困', student_answer: '困倦', read_confidence: 1, correct_answer: '困倦', is_correct: true, check: { kind: 'none' as const } }],
  },
};
const steps = {
  ok: true as const,
  sheet: {
    worksheetId: 'w-step', subject: 'chinese' as const, title: '选步骤', skipped: [] as string[],
    items: [{
      question: '下一步是？', options: ['A. 第一步', 'B. 第二步'], student_answer: 'A. 第一步',
      read_confidence: 1, correct_answer: 'A. 第一步', is_correct: true, check: { kind: 'none' as const },
    }],
  },
};
const hints = {
  ok: true as const,
  sheet: {
    worksheetId: 'w-hint', subject: 'chinese' as const, title: '选词', skipped: [] as string[],
    items: [{
      question: '选一个', options: ['A. 提示', 'B. 提醒'], student_answer: 'B. 提醒',
      read_confidence: 1, correct_answer: 'B. 提醒', is_correct: true, check: { kind: 'none' as const },
    }],
  },
};
const add: PracticeSet = {
  setId: 'add', subject: 'math', skill: '加法', tip: null, model: 'fake',
  items: [{ level: 1, q_zh: '8+5=?', q_en: '', answer: '13', check: { kind: 'arith', expr: '8+5' }, choices: [], hint_zh: '先凑十' }],
};
const pick: PracticeSet = {
  ...add, setId: 'pick', skill: '选择',
  items: [{ ...add.items[0], q_zh: '下一步是？', answer: 'A. 第一步', check: { kind: 'none' }, choices: ['A. 第一步', 'B. 第二步'] }],
};
const toolsOf = (sheet: typeof zuCi | typeof steps | typeof hints, set: PracticeSet) => makeTools({
  askBrowser: async () => sheet, practice: async () => set, learner: () => { throw new Error('unused'); }, save: () => {}, show: () => {},
});
const recorded = async (source: 'homework' | 'practice', answer: string, sheet: typeof zuCi | typeof steps | typeof hints = zuCi, set: PracticeSet = add) => {
  const tools = toolsOf(sheet, set);
  if (source === 'homework') await tools.run([call('check_homework')]);
  else await tools.run([call('make_practice', { skill: set.skill })]);
  const output = (await tools.run([call('record_attempt', { source, id: 1, answer })]))[0].output as { not_an_answer?: boolean; right?: boolean };
  return { refused: output.not_an_answer === true, right: output.right ?? null };
};

it('VOICE: lost or teach phrases sent to record_attempt are not answers', { meta: { guards: ['R341.26'] } }, async () => {
  const asks = [
    "I don't know", 'I do not know', "I'm not sure", "I can't do it", "I don't understand", "I don't get it", "I'm stuck",
    'help me', 'teach me', 'show me', '选a还是b', '是a还是b', '填哪个', '选哪个', '没听懂', '听不明白', '看不明白',
    '不太懂', '不太会', '帮帮我', '能帮我吗', '教教我', '算不出来', '做不出来',
    '我没听懂', '老师，帮帮我', '这题我不太会', '选加法还是减法',
    "I don't know this one", "I'm not sure about it", 'can you help me', 'please help me',
  ] as const;
  const sources = ['homework', 'practice'] as const;
  const rows = await Promise.all(sources.flatMap((source) => asks.map((answer) => recorded(source, answer))));
  expect(rows.map(({ refused }) => refused)).toEqual(rows.map(() => true));
});

it('VOICE: bare words and sentences that only contain a help word stay wrong answers', { meta: { guards: ['R341.27'] } }, async () => {
  const words = [
    '困难', '解释', '帮助', '难题', '不知道', '不会', '为什么', 'hard', 'help', 'how', 'why', 'It is not hard', '很困难', 'I can help',
    "I don't know him", "I can't do it well", 'I am not sure of my name', '他不太会游泳', '不太冷', '帮我',
  ] as const;
  const sources = ['homework', 'practice'] as const;
  const rows = await Promise.all(sources.flatMap((source) => words.map((answer) => recorded(source, answer))));
  expect(rows.map(({ refused, right }) => ({ refused, right }))).toEqual(rows.map(() => ({ refused: false, right: false })));
});

it('VOICE: a printed choice that looks like help is still graded on record_attempt', { meta: { guards: ['R341.28'] } }, async () => {
  const homework = [
    ['第二步', steps], ['B. 第二步', steps], ['提示', hints],
  ] as const;
  const practice = [['B. 第二步。', pick], ['第二步', pick]] as const;
  const hw = await Promise.all(homework.map(([answer, sheet]) => recorded('homework', answer, sheet)));
  const pr = await Promise.all(practice.map(([answer, set]) => recorded('practice', answer, zuCi, set)));
  expect([...hw, ...pr].map(({ refused, right }) => ({ refused, right }))).toEqual([...hw, ...pr].map(() => ({ refused: false, right: false })));
});

it('VOICE: bare 提示 stays a wrong 组词 answer and 给个提示 stays a hint', { meta: { guards: ['R341.29'] } }, async () => {
  const sources = ['homework', 'practice'] as const;
  const tips = await Promise.all(sources.map((source) => recorded(source, '提示')));
  const hintsAsked = await Promise.all(sources.map((source) => recorded(source, '给个提示')));
  expect(tips.map(({ refused, right }) => ({ refused, right }))).toEqual(tips.map(() => ({ refused: false, right: false })));
  expect(hintsAsked.map(({ refused }) => refused)).toEqual(hintsAsked.map(() => true));
});
