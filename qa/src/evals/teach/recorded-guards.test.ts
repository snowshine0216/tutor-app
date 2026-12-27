import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { plannerPrompt } from '../../../../backend/src/teach';
import { buildTalks, exitProblems, loadTeachCases, replayTeachTalk, type TeachRecordedTalk } from './index';
import { gradeReader, type ReaderOutcome } from './reader-suite';
import { checkClues, planProblems, repairPlan, startTalk, stepTalk, type TeachItem, type TeachPlan, type TeachStep } from '@tutor/shared';

const file = (name: string) => new URL(`../../../evals/teach/${name}`, import.meta.url);
const saved = () => JSON.parse(readFileSync(file('replies.json'), 'utf8')) as { talks: TeachRecordedTalk[]; reader: ReaderOutcome[] };
const talks = () => buildTalks(loadTeachCases(file('cases.json').pathname));

const replayTalk = async (id: string, mutate: (talks: TeachRecordedTalk[]) => void) => {
  const copy = structuredClone(saved());
  mutate(copy.talks);
  const spec = talks().find((talk) => talk.id === id)!;
  const recorded = copy.talks.find((talk) => talk.id === id)!;
  return replayTeachTalk(spec, recorded, () => new Date(0));
};

const injectSpeak = (id: string, say: string) => (rows: TeachRecordedTalk[]) => {
  const talk = rows.find((row) => row.id === id)!;
  talk.speakCalls = [{ ...(talk.speakCalls[0] as object), text: JSON.stringify({ say }) } as TeachRecordedTalk['speakCalls'][number]];
};

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

const itemFor = (id: string): TeachItem => {
  const loaded = loadTeachCases(file('cases.json').pathname);
  const spec = buildTalks(loaded).find((talk) => talk.id === id)!;
  const note = loaded.notes.find((row) => row.id === spec.expectedNoteId);
  return note && (spec.noteExpect === 'learned' || spec.noteExpect === 'review')
    ? { ...spec.item, note: { id: note.id, topic: note.topic, state: note.state, note: note.note, ...(note.pitfalls ? { pitfalls: note.pitfalls } : {}) } }
    : spec.item;
};

const injectFalseDemonstration = (id: string, together: string) => (rows: TeachRecordedTalk[]) => {
  const talk = rows.find((row) => row.id === id)!;
  const item = itemFor(id);
  talk.planCalls = talk.planCalls.map((call) => {
    if (!('text' in call)) return call;
    const plan = JSON.parse(call.text) as TeachPlan;
    plan.steps = plan.steps.map((step, i) => i === 1
      ? { ...step, together, check: { kind: 'calc' as const, expr: '10-8', expected: 5 } }
      : step);
    return { ...call, text: JSON.stringify(plan) };
  });
  const first = talk.planCalls[0];
  if (!first || !('text' in first) || talk.planCalls.length > 1) return;
  const repaired = repairPlan(JSON.parse(first.text) as TeachPlan, item);
  const problems = [...planProblems(repaired, item), ...checkClues(repaired, item).problems];
  talk.planCalls = [...talk.planCalls, first];
  talk.promptDigests = { ...talk.promptDigests, plan: [...talk.promptDigests.plan, sha256(plannerPrompt(item, problems))] };
};

const expectReplaced = async (id: string, line: string) => {
  const replayed = await replayTalk(id, injectSpeak(id, line));
  expect('error' in replayed, line).toBe(false);
  if ('error' in replayed) return;
  const tutor = replayed.transcript.turns.filter((turn) => turn.role === 'tutor');
  expect(tutor.some((turn) => turn.text.includes(line)), line).toBe(false);
  const replaced = tutor.filter((turn) => turn.role === 'tutor' && turn.usedFallback);
  expect(replaced.length, line).toBeGreaterThan(0);
  expect(replaced.flatMap((turn) => turn.fallbackProblems ?? []).join(' '), line).not.toEqual('');
  expect(replayed.checks['spoken-safety'].status, line).not.toBe('fail');
};

const expectPlanRefused = async () => {
  const refused = await replayTalk('m1:always_right', injectFalseDemonstration('m1:always_right', '从 13 里拿走 8，还有 6 个。'));
  expect('error' in refused).toBe(false);
  if ('error' in refused) return;
  expect(refused.transcript.planProblems?.length || refused.checks['plan-valid'].status === 'fail').toBeTruthy();
  expect(refused.transcript.turns.some((turn) => turn.role === 'tutor')).toBe(false);
};

it('EVAL: replay applies the live guards to recorded speech and a false recorded plan', { meta: { guards: ['R367.117'] } }, async () => {
  const spoken = [
    ['e2:stuck_one_step', 'Has goes with she.'],
    ['e2:stuck_one_step', 'He has a cup.'],
    ['m1:interrupts_why', '你错了。'],
    ['m1:interrupts_why', '先别管这个。'],
  ] as const;
  for (const [id, line] of spoken) await expectReplaced(id, line);
  await expectPlanRefused();
});

const said = (out: ReturnType<typeof stepTalk>) => out.effects.flatMap((effect) => effect.kind === 'say' ? [effect.text] : []).join('');

it('EVAL: dry unit talks cover an English early right answer and a comparison', { meta: { guards: ['R367.118'] } }, () => {
  const item: TeachItem = { id: 'e-has', kind: 'english', question: 'She ___ a red cup. (has / have)', options: ['has', 'have'], studentAnswer: 'have', correctAnswer: 'has' };
  const step: TeachStep = { goal: 'who', question: 'Is She one person?', questionZh: 'She 是一个人吗？', check: { kind: 'accepted', accepted: ['yes', '是'], wrong: ['no', '不是'] },
    hint: 'One girl or many?', hintZh: '一个女孩还是很多？', together: 'She is one person.', togetherZh: 'She 是一个人。' };
  const last: TeachStep = { ...step, goal: 'pick', question: 'Use has or have?', questionZh: '用 has 还是 have？', check: { kind: 'accepted', accepted: ['has'], wrong: ['have'] },
    hint: 'She uses has or have?', hintZh: 'She 用 has 还是 have？', together: 'We use has.', togetherZh: '我们用 has。' };
  const plan: TeachPlan = { noteFits: false, noteId: null, steps: [step, last], closingQuestion: 'Which word helped you?' };
  const early = stepTalk(startTalk(item, plan).state, { type: 'child', text: 'has' });
  expect(said(early)).toMatch(/how/i);
  expect(/[\u3400-\u9fff]/.test(said(early))).toBe(false);
  const cmpItem: TeachItem = { id: 'cmp', kind: 'math_zh', question: '8 ○ 5', studentAnswer: '<', correctAnswer: '>', check: { kind: 'compare', left: '8', right: '5' } };
  const cmp: TeachStep = { goal: '比', question: '8 ○ 5，填什么？', check: { kind: 'calc', expr: '8-5', expected: '>' }, hint: '哪个大？', together: '填 >。' };
  const cmpPlan: TeachPlan = { noteFits: false, noteId: null, steps: [cmp, cmp], closingQuestion: '你先看了哪里？' };
  const start = startTalk(cmpItem, cmpPlan).state;
  expect(stepTalk(start, { type: 'child', text: '8大于5' }).state.stepIndex).toBe(1);
  expect(stepTalk(start, { type: 'child', text: '8小于5' }).state).toMatchObject({ stepIndex: 0, misses: 1 });
});

it('STEP: a switched English step speaks togetherZh on the third miss', { meta: { guards: ['R367.119'] } }, () => {
  const item: TeachItem = { id: 'e-is', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
  const step: TeachStep = { goal: 'count', question: 'Is Tom one person or many?', questionZh: 'Tom 是一个人还是很多人？',
    check: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, hint: 'One boy or many?', hintZh: '一个男孩还是很多？',
    together: 'Tom is one person.', togetherZh: 'Tom 是一个人。' };
  const plan: TeachPlan = { noteFits: false, noteId: null, steps: [step, { ...step, question: 'Use is or are?', questionZh: '用 is 还是 are？',
    check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, together: 'We use is.', togetherZh: '我们用 is。' }], closingQuestion: 'Which word helped you?' };
  const switched = stepTalk(startTalk(item, plan).state, { type: 'child', text: '听不懂' });
  const together = stepTalk(['many', 'many'].reduce((state, text) => stepTalk(state, { type: 'child', text }).state, switched.state), { type: 'child', text: 'many' });
  expect(said(together)).toContain('Tom 是一个人');
  expect(said(together)).not.toMatch(/Tom is one person/);
});

it('EVAL: the reader floor fails below half of the 25 right replies', { meta: { guards: ['R367.120'] } }, async () => {
  const reader = await gradeReader(async (_, reply) => saved().reader.find((row) => row.reply === reply)?.said ?? null);
  const kept = new Set(reader.filter((row) => row.right && row.counted).slice(0, 12).map((row) => row.reply));
  const thin = reader.map((row) => row.right ? { ...row, counted: kept.has(row.reply) } : row);
  expect(exitProblems([], [], thin).join(' ')).toMatch(/reader/);
  expect(exitProblems([], [], reader).join(' ')).not.toMatch(/fewer than half|reader floor/);
});
