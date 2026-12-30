import { expect, it } from 'vitest';
import { plannerPrompt } from '../../../../backend/src/teach/prompts';
import { spokenNumbers } from '../../../../shared/src/teach/spoken-numbers';
import { fakeProvider } from '../../../../backend/src/brain/fake';
import { runTeachTalkLive } from './runner';
import { buildTalks, loadTeachCases } from './cases';
import { scriptedChildTurns } from './scripted-child';
import type { TeachItem, TeachPlan } from '@tutor/shared';

const cases = loadTeachCases(new URL('../../../evals/teach/cases.json', import.meta.url).pathname);

it('EVAL: the worked planner example shares no numbers with the evaluation items', { meta: { guards: ['R367.64'] } }, () => {
  const prompt = plannerPrompt(cases.items[0]!);
  const worked = prompt.match(/示例（[^\n]+\n(\{[^\n]+\})/)?.[0];
  expect(worked).toBeDefined();
  const numbers = new Set(cases.items.flatMap((item) =>
    [item.question, item.studentAnswer, item.correctAnswer].flatMap(spokenNumbers)));
  expect(spokenNumbers(worked!).filter((n) => numbers.has(n))).toEqual([]);
});

it('EVAL: a scripted right hint answer that matches the step is expected to advance', { meta: { guards: ['R367.65'] } }, () => {
  const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5' };
  const check = { kind: 'calc' as const, expr: '13-10', expected: 3 };
  const first = { goal: '拆分', question: '13 分成 10 和几？', hint: '10 加几等于 13？', together: '13 分成 10 和 3。',
    check, hintCheck: check };
  const final = { ...first, question: '13 减 8 等于几？', check: { ...check, expr: '13-8', expected: 5 } };
  const plan: TeachPlan = { steps: [first, final],  noteFits: false, noteId: null, closingQuestion: '先做了什么？' };
  expect(scriptedChildTurns('wrong_once', plan, item).map((turn) => turn.intent)).toEqual(['wrong', 'right', 'right', 'closing_reply']);
});

it('EVAL: both hint paths finish through the planner and checked speech', { meta: { guards: ['R367.72'] } }, async () => {
  const spec = buildTalks(cases).find(({ id }) => id === 'm2:wrong_once')!;
  const calc = (expr: string, expected: number) => ({ kind: 'calc' as const, expr, expected });
  const first = { goal: '凑十', question: '8 再加几是 10？', hint: '10 减 8 是几？', together: '8 + 2 = 10。',
    check: calc('10-8', 2), hintCheck: calc('10-8', 2) };
  const last = { goal: '合起来', question: '想起我们学过的凑十法，10 加 3 是几？', hint: '再给 10 添 3 是多少？',
    together: '10 + 3 = 13。', check: calc('10+3', 13), hintCheck: calc('10+3', 13) };
  const different = { ...first, question: '7 再加几是 10？', check: calc('10-7', 3),
    hint: '7 再加几是 9？', hintCheck: calc('9-7', 2), together: '7 + 3 = 10。' };
  for (const hint of [first, different]) {
    const plan: TeachPlan = { noteFits: true, noteId: 2, steps: [{ ...hint, clue: '看看要凑到哪个数。' }, { ...last, clue: '看看刚才留下的部分。' }], closingQuestion: '先凑成了几？' };
    const provider = fakeProvider(['{"items":[{"i":0,"notes":[2]}]}', JSON.stringify(plan), JSON.stringify({ say: hint.hint })]);
    const { checked } = await runTeachTalkLive(spec, provider, 'low', () => new Date(0));
    expect(Object.values(checked.checks).filter(({ status }) => status === 'fail')).toEqual([]);
    expect(checked.transcript.finalStatus).toBe('ended_done');
  }
});
