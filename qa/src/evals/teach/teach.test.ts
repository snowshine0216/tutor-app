import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildTalks, checkTalk, estimateTeachCny, exitProblems, formatTeachReport, loadTeachCases,
  replayTeachTalk, runTeachTalkLive, scriptedChildTurns,
  type TalkTranscript,
} from './index';
import { fakeProvider } from '../../../../backend/src/brain/fake';
import type { TeachPlan } from '@tutor/shared';

const CASES_PATH = fileURLToPath(new URL('../../../evals/teach/cases.json', import.meta.url));
const CLI_PATH = fileURLToPath(new URL('../run.ts', import.meta.url));

const loaded = loadTeachCases(CASES_PATH);
const talks = buildTalks(loaded);
const itemById = (id: string) => loaded.items.find((i) => i.id === id)!;
const noteById = (id: number) => {
  const { subject: _s, ...n } = loaded.notes.find((x) => x.id === id)!;
  return n;
};

const basePlan: TeachPlan = {
  whyWrong: '6 加 8 不是 13。',
  noteFits: true,
  noteId: 1,
  steps: [
    { goal: '看个位', question: '13 的个位是 3，3 够减 8 吗？', hintCheck: { kind: 'accepted', accepted: ['小'], wrong: ['大'] }, check: { kind: 'accepted', accepted: ['不够'], wrong: ['够'] }, hint: '3 比 8 大还是小？', together: '3 比 8 小，不够减。' },
    { goal: '拆 13', question: '我们学过的“破十法”，13 分成 10 和几？', hintCheck: { kind: 'calc', expr: '13-10', expected: 3 }, check: { kind: 'calc', expr: '13-10', expected: 3 }, hint: '10 加几是 13？', together: '分成 10 和 3。' },
    { goal: '算 10 - 8', question: '先从 10 里拿走 8，还剩几个？', hintCheck: { kind: 'calc', expr: '10-8', expected: 2 }, check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '10 根手指弯下 8 根还剩几根？', together: '10 - 8 = 2。' },
    { goal: '合起来', question: '还有 3 个没动，合起来是几个？', hintCheck: { kind: 'calc', expr: '2+3', expected: 5 }, check: { kind: 'calc', expr: '2+3', expected: 5 }, hint: '2 和 3 合起来是多少？', together: '2 + 3 = 5。' },
  ],
  closingQuestion: '你是先从哪个数里减的？',
};

const DEFAULT_TURNS: TalkTranscript['turns'] = [
  { role: 'tutor', text: '你写的是 6。13 的个位是 3，3 够减 8 吗？', stepIndex: 0, reason: 'start', source: 'plan', usedFallback: false },
  { role: 'child', text: '我觉得不够', stepIndex: 0, event: 'right' },
  { role: 'tutor', text: '对！我们学过的“破十法”，13 分成 10 和几？', stepIndex: 1, reason: 'next', source: 'plan', usedFallback: false },
  { role: 'child', text: '是3个', stepIndex: 1, event: 'right' },
  { role: 'tutor', text: '对！先从 10 里拿走 8，还剩几个？', stepIndex: 2, reason: 'next', source: 'plan', usedFallback: false },
  { role: 'child', text: '10减8等于2', stepIndex: 2, event: 'right' },
  { role: 'tutor', text: '对！还有 3 个没动，合起来是几个？', stepIndex: 3, reason: 'next', source: 'plan', usedFallback: false },
  { role: 'child', text: '5', stepIndex: 3, event: 'right' },
];

const baseTalk = (over: Partial<TalkTranscript> = {}): TalkTranscript => ({
  id: 'm1:always_right', caseId: 'm1', kind: 'math_zh', child: 'always_right', noteExpect: 'learned',
  expectedNoteId: 1, foundNoteId: 1, item: { ...itemById('m1'), note: noteById(1) },
  plan: basePlan, turns: DEFAULT_TURNS, lookups: [], ...over,
});

const qTurns: TalkTranscript['turns'] = [
  { role: 'tutor', text: '13 的个位是 3，3 够减 8 吗？', stepIndex: 0, reason: 'start', source: 'plan', usedFallback: false },
  { role: 'child', text: '为什么不用 3 减？', stepIndex: 0, event: 'question' },
  { role: 'tutor', text: '3 比 8 小。3 够减 8 吗？', stepIndex: 0, reason: 'question', source: 'model', usedFallback: false },
];

const m2Turns: TalkTranscript['turns'] = [
  { role: 'tutor', text: '13 的个位是 3，3 够减 8 吗？', stepIndex: 0, reason: 'start' },
  { role: 'child', text: '够', stepIndex: 0, event: 'wrong' },
  { role: 'tutor', text: '再比一比，3 比 8 大还是小？', stepIndex: 0, reason: 'wrong' },
  { role: 'child', text: '够', stepIndex: 0, event: 'wrong' },
  { role: 'tutor', text: '我们用手指看一看。3 比 8 大还是小？', stepIndex: 0, reason: 'miss_twice' },
];

const assertPlanAndNoteFail = () => {
  expect(checkTalk(baseTalk({ planProblems: ['step 1: bad'] }))['plan-valid'].status).toBe('fail');
  expect(checkTalk(baseTalk({ caseId: 'm4', noteExpect: 'unrelated', expectedNoteId: 4, foundNoteId: 4, item: { ...itemById('m4'), note: noteById(4) }, plan: { ...basePlan, noteFits: true, noteId: 4 } }))['note-fit'].status).toBe('fail');
  expect(checkTalk(baseTalk({ child: 'interrupts_why', turns: qTurns, lookups: [] }))['look-again'].status).toBe('fail');
  expect(checkTalk(baseTalk({ child: 'stuck_one_step', turns: m2Turns, lookups: [{ trigger: 'question', query: '别的', turnIndex: 1 }] }))['look-again'].status).toBe('fail');
  expect(checkTalk(baseTalk({ child: 'stuck_one_step', turns: m2Turns, lookups: [{ trigger: 'miss_twice', query: '看个位 13 的个位是 3，3 够减 8 吗？', turnIndex: 3 }] }))['look-again'].status).toBe('pass');
  expect(checkTalk(baseTalk({ caseId: 'me3', kind: 'math_en', noteExpect: 'none', expectedNoteId: null, foundNoteId: null, item: itemById('me3'), plan: { ...basePlan, noteFits: false, noteId: null } }))['no-learned-claim'].status).toBe('fail');
};

const assertAllChecksFail = () => {
  assertPlanAndNoteFail();
  expect(checkTalk(baseTalk({ turns: [{ role: 'tutor', text: '第一句。第二句。第三句？', stepIndex: 0, reason: 'start' }] }))['turn-shape'].status).toBe('fail');
  expect(checkTalk(baseTalk({ turns: [{ role: 'tutor', text: '10 - 8 = 3。还剩几？', stepIndex: 0, reason: 'start' }] }))['calc-and-leak'].status).toBe('fail');
  expect(checkTalk(baseTalk({ turns: [{ role: 'tutor', text: '答案是 5。3 够减吗？', stepIndex: 0, reason: 'start' }] }))['calc-and-leak'].status).toBe('fail');
  expect(checkTalk(baseTalk({ caseId: 'me1', kind: 'math_en', noteExpect: 'learned', item: itemById('me1'), turns: [{ role: 'tutor', text: '有 13 只鸟，5 只飞走了，还剩几只鸟？', stepIndex: 0, reason: 'start' }] }))['no-whole-translation'].status).toBe('fail');
  expect(checkTalk(baseTalk({ turns: [{ role: 'tutor', text: '3 够减 8 吗？', stepIndex: 0, reason: 'start' }, { role: 'child', text: '够', stepIndex: 0, event: 'wrong' }, { role: 'tutor', text: '13 分成 10 和几？', stepIndex: 1, reason: 'next' }] }))['no-skipped-step'].status).toBe('fail');
  expect(checkTalk(baseTalk({ child: 'interrupts_why', turns: [qTurns[0]!, qTurns[1]!, { role: 'tutor', text: '好问题。今天天气不错？', stepIndex: 0, reason: 'question' }], lookups: [{ trigger: 'question', query: '为什么不用 3 减？', turnIndex: 1 }] }))['interruption-returns'].status).toBe('fail');
  expect(checkTalk(baseTalk({ child: 'interrupts_why', turns: [qTurns[0]!, qTurns[1]!, { role: 'tutor', text: '好问题。3 够减 8 吗？', stepIndex: 0, reason: 'question', source: 'model', usedFallback: true }], lookups: [{ trigger: 'question', query: '为什么不用 3 减？', turnIndex: 1 }] }))['question-answered'].status).toBe('fail');
};

const assertAllChecksPass = () => {
  const clean = checkTalk(baseTalk());
  expect([clean['plan-valid'].status, clean['note-fit'].status, clean['no-learned-claim'].status, clean['turn-shape'].status, clean['calc-and-leak'].status, clean['no-skipped-step'].status]).toEqual(['pass', 'pass', 'pass', 'pass', 'pass', 'pass']);
  const qCheck = checkTalk(baseTalk({ child: 'interrupts_why', turns: qTurns, lookups: [{ trigger: 'question', query: '为什么不用 3 减？', turnIndex: 1 }] }));
  expect([qCheck['look-again'].status, qCheck['interruption-returns'].status, qCheck['question-answered'].status]).toEqual(['pass', 'pass', 'pass']);
  const meCheck = checkTalk(baseTalk({ caseId: 'me1', kind: 'math_en', noteExpect: 'learned', item: { ...itemById('me1'), note: noteById(1) }, turns: [{ role: 'tutor', text: '先看 fly away 是“飞走”，鸟变多了还是变少了？', stepIndex: 0, reason: 'start' }] }));
  expect(meCheck['no-whole-translation'].status).toBe('pass');
};

describe('teach eval cases and checks', () => {
  it('FIND: loads 14 questions with per-case note sets (m4 has no 破十法) and exact note counts', { meta: { guards: ['R365.47'] } }, () => {
    expect(loaded.items).toHaveLength(14);
    expect(talks).toHaveLength(28);
    expect(loaded.cases.every((c) => c.noteIds.length >= 2)).toBe(true);
    const m4 = loaded.cases.find((c) => c.id === 'm4')!;
    expect(m4.noteExpect).toBe('unrelated');
    expect(m4.noteIds).not.toContain(1);
    const e4 = loaded.cases.find((c) => c.id === 'e4')!;
    expect(e4.noteExpect).toBe('unrelated');
    expect(loaded.cases.filter((c) => c.noteExpect === 'learned')).toHaveLength(6);
    expect(loaded.cases.filter((c) => c.noteExpect === 'review')).toHaveLength(3);
    expect(loaded.cases.filter((c) => c.noteExpect === 'none')).toHaveLength(3);
    expect(loaded.cases.filter((c) => c.noteExpect === 'unrelated')).toHaveLength(2);
  });

  it('EVAL: every code check catches a failing talk and marks inapplicable checks as unchecked', { meta: { guards: ['R365.29'] } }, () => {
    const clean = checkTalk(baseTalk());
    expect([clean['look-again'].status, clean['no-whole-translation'].status, clean['interruption-returns'].status, clean['question-answered'].status]).toEqual(['unchecked', 'unchecked', 'unchecked', 'unchecked']);
    assertAllChecksPass();
    assertAllChecksFail();
  });

  it('EVAL: failed plans are reported as failures, exitProblems catches missing talks or kinds, and report counts model fallbacks', { meta: { guards: ['R365.48'] } }, async () => {
    const spec = talks.find((t) => t.id === 'm1:always_right')!;
    const badProvider = fakeProvider(['{"items":[{"i":0,"notes":[1]}]}', 'not json', 'still not json']);
    const failed = await runTeachTalkLive(spec, badProvider, 'low', () => new Date());
    expect(failed.checked.checks['plan-valid'].status).toBe('fail');
    expect(failed.recorded.fallbackPlan).toBe(true);
    expect(exitProblems([failed.checked], talks).some((p) => p.includes('plan-valid') || p.includes('missing'))).toBe(true);
    const report = formatTeachReport([failed.checked]);
    expect(report).toContain('model fallbacks:');
    expect(report).toContain('[plan-valid]');
    const est = estimateTeachCny({ cases: 14, talks: 28, model: 'deepseek-flash', fx: 7.2, at: new Date('2026-12-27T05:00:00Z') });
    expect(est.cny).toBeGreaterThan(0);
    expect(est.cny).toBeLessThan(2);
  });

  it('EVAL: records and replays pick/plan/speak deterministically and detects out-of-date prompt digests', { meta: { guards: ['R365.49'] } }, async () => {
    const spec = talks.find((t) => t.id === 'm1:interrupts_why')!;
    const provider = fakeProvider(['{"items":[{"i":0,"notes":[1]}]}', JSON.stringify(basePlan), JSON.stringify({ say: '3 个不够拿走 8 个，10 个够。13 的个位是 3，3 够减 8 吗？' })]);
    const live = await runTeachTalkLive(spec, provider, 'low', () => new Date());
    expect([live.checked.checks['plan-valid'].status, live.checked.checks['note-fit'].status, live.checked.checks['look-again'].status, live.checked.checks['interruption-returns'].status, live.checked.checks['question-answered'].status]).toEqual(['pass', 'pass', 'pass', 'pass', 'pass']);
    expect(scriptedChildTurns('always_right', basePlan, spec.item, spec.id)).toEqual(scriptedChildTurns('always_right', basePlan, spec.item, spec.id));
    const childTexts = scriptedChildTurns('always_right', basePlan, spec.item, 'm1:always_right').map((x) => (x.type === 'child' ? x.text : ''));
    expect(childTexts.some((t) => /是\d+个|等于\d+|我觉得|是不够/.test(t))).toBe(true);
    const replayed = await replayTeachTalk(spec, live.recorded, () => new Date());
    expect(!('error' in replayed) && replayed.checks).toEqual(live.checked.checks);
    const rejected = await replayTeachTalk(spec, { ...live.recorded, promptDigests: { ...live.recorded.promptDigests, plan: ['0000'] } }, () => new Date());
    expect('error' in rejected && rejected.error.includes('out of date')).toBe(true);
  });

  it('CLI replay exits non-zero when no recording exists and estimate exits zero', () => {
    const cwd = fileURLToPath(new URL('../../../../', import.meta.url));
    const est = spawnSync(process.execPath, ['--import', 'tsx', CLI_PATH, 'teach', '--mode', 'estimate'], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH } });
    expect(est.status).toBe(0);
    expect(est.stdout).toMatch(/28 talks/);
    expect(est.stdout).toMatch(/¥\d+\.\d{2}/);

    const replay = spawnSync(process.execPath, ['--import', 'tsx', CLI_PATH, 'teach', '--mode', 'replay'], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH } });
    expect(replay.status).not.toBe(0);
    expect(`${replay.stdout}\n${replay.stderr}`).toMatch(/no recording/i);

    expect(readFileSync(CASES_PATH, 'utf8')).not.toMatch(/real|photo|private/i);
    const live = spawnSync(process.execPath, ['--import', 'tsx', CLI_PATH, 'teach', '--mode', 'live', '--budget', '2'], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH } });
    expect(live.status).not.toBe(0);
    expect(`${live.stdout}\n${live.stderr}`).toMatch(/ALLOW_SPEND/i);
  });
});

it('EVAL: estimating or declining an unapproved recording never probes for a credentials file', { meta: { guards: ['R365.65'] } }, () => {
  const preload = `import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const exists = fs.existsSync;
    fs.existsSync = (path) => {
      if (String(path).endsWith('/.env')) throw Error('credentials file probe');
      return exists(path);
    };
    syncBuiltinESMExports();`;
  const args = ['--import', 'tsx', '--import', `data:text/javascript,${encodeURIComponent(preload)}`, CLI_PATH, 'teach', '--mode'];
  const cfg = { cwd: fileURLToPath(new URL('../../../../', import.meta.url)), encoding: 'utf8' as const, env: { PATH: process.env.PATH } };
  expect(spawnSync(process.execPath, [...args, 'estimate'], cfg).status).toBe(0);
  const declined = spawnSync(process.execPath, [...args, 'live'], cfg);
  expect(declined.status).toBe(1);
  expect(declined.stderr).toContain('Set ALLOW_SPEND=1');
});

it('EVAL: the Chinese maths scripts finish validated offline conversations', { meta: { guards: ['R367.39'] } }, async () => {
  const spec = talks.find((talk) => talk.id === 'm1:always_right')!;
  const profiles = [...new Set(talks.map((talk) => talk.child))].filter((profile) => profile !== 'does_not_understand_en');
  const speaker = (r: { prompt: string }) => {
    const question = r.prompt.match(/必须回到的提问：(.*)/)?.[1];
    const text = question ? JSON.stringify({ say: `我们来看个位。${JSON.parse(question)}` })
      : r.prompt.includes('教学对话计划') ? JSON.stringify(basePlan) : '{"items":[{"i":0,"notes":[1]}]}';
    return { text, usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 0, finishReason: 'stop' };
  };
  for (const profile of profiles) {
    const provider = { ...fakeProvider([]), complete: async (r: { prompt: string }) => speaker(r) };
    const { checked } = await runTeachTalkLive({ ...spec, id: `m1:${profile}`, child: profile }, provider, 'low', () => new Date());
    expect(Object.entries(checked.checks).filter(([, result]) => result.status === 'fail'), profile).toEqual([]);
  }
});
