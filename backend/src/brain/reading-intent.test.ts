// T128 (N2): decide in one pure function when a model-written follow-up explains the question.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { asksMethod, needsHelp, shouldFetchNotes, type ExplainTurn } from './reading-intent';
import { askLesson, parseLesson } from './reading';
import { fakeProvider } from './fake';

const base: ExplainTurn = { question: '', assessment: { kind: 'none' }, word: null, pronounce: null };
const wrong: ExplainTurn['assessment'] = { kind: 'verdict', verdict: { right: false } };
const right: ExplainTurn['assessment'] = { kind: 'verdict', verdict: { right: true } };

// Exact pre-refactor needsHelp regex kept here to prove parity after splitting into shared constants.
const OLD_NEEDS_HELP = /什么意思|啥意思|意思呀|的意思|怎么(?:读|念)|读什么|念什么|不(?:太)?懂|没懂|没明白|听不明白|看不明白|没听懂|没看懂|不明白|不会|不知道|翻译|解释|讲的是什么|what.*mean|how (?:do you|to) (?:read|pronounce|say)|pronounce|translate|don[’']?t get|meaning|don['’]?t (?:understand|know|get it)|do not understand|confused|can['’]?t understand/i;

it('ASK: shouldFetchNotes selects only method, non-word help and wrong verdicts', { meta: { guards: ['R330.11'] } }, () => {
  const cases: [string, ExplainTurn, boolean][] = [
    ['method zh', { ...base, question: '怎么做？' }, true],
    ['method en', { ...base, question: 'how do I solve this?' }, true],
    ['next step', { ...base, question: '下一步呢？' }, true],
    ['does not understand zh', { ...base, question: '我没懂' }, true],
    ['does not understand en', { ...base, question: "I don't understand" }, true],
    ['word meaning', { ...base, question: 'before 是什么意思', word: 'before' }, false],
    ['pronunciation', { ...base, question: 'before 怎么读', pronounce: 'before' }, false],
    ['reading aloud zh', { ...base, question: '请再读一遍' }, false],
    ['reading aloud en', { ...base, question: 'read it' }, false],
    ['confirm', { ...base, question: 'maybe cat', assessment: { kind: 'confirm' } }, false],
    ['retry', { ...base, question: 'not cat', assessment: { kind: 'retry' } }, false],
    ['right verdict', { ...base, question: 'cat', assessment: right }, false],
    ['wrong verdict', { ...base, question: 'dog', assessment: wrong }, true],
  ];
  expect(cases.map(([label, turn]) => [label, shouldFetchNotes(turn)]))
    .toEqual(cases.map(([label, , want]) => [label, want]));
});

it('ASK: shouldFetchNotes returns false for reading and translating requests', { meta: { guards: ['R330.50'] } }, () => {
  const samples = [
    '这句话怎么读', '这题怎么读？', '帮我翻译一下', '这句话什么意思', '这题什么意思',
    '这题讲的是什么', '解释一下这句话的意思', '选项都是什么意思',
    'what does this sentence mean', 'translate please', 'how do you read this',
  ];
  expect(samples.map((q) => [q, shouldFetchNotes({ ...base, question: q })]))
    .toEqual(samples.map((q) => [q, false]));
});

it('ASK: shouldFetchNotes returns true for method, confusion, explain and why requests', { meta: { guards: ['R330.51'] } }, () => {
  const samples = ['怎么做', '我不会', '不知道', '我不懂', '解释一下', '为什么', '为什么选 b？', 'why is it b?', '我不懂怎么做'];
  expect(samples.map((q) => [q, shouldFetchNotes({ ...base, question: q })]))
    .toEqual(samples.map((q) => [q, true]));
});

it('ASK: shouldFetchNotes precedence gives how over reading, and reading over confused and quoted why', { meta: { guards: ['R330.52'] } }, () => {
  const cases: [string, boolean][] = [
    ['这句话怎么读，怎么做？', true],
    ['帮我翻译一下，这题怎么做', true],
    ['我不懂这句话什么意思', false],
    ['不懂怎么读', false],
    ['“为什么”怎么读', false],
  ];
  expect(cases.map(([q]) => [q, shouldFetchNotes({ ...base, question: q })])).toEqual(cases);
});

it('ASK: needsHelp matches the old regex on every table input', { meta: { guards: ['R330.53'] } }, () => {
  const inputs = [
    '这句话怎么读', '这题怎么读？', '帮我翻译一下', '这句话什么意思', '这题什么意思', '这题讲的是什么',
    '解释一下这句话的意思', '选项都是什么意思', 'what does this sentence mean', 'translate please',
    'how do you read this', '怎么做', '我不会', '不知道', '我不懂', '解释一下', '为什么', '为什么选 b？',
    'why is it b?', '我不懂怎么做', '“为什么”怎么读', '请再读一遍', 'cat', '我没听懂', '不太懂', '没明白',
    "I don't get it", "can't understand", 'confused', 'how to pronounce', 'meaning of apple',
    '啥意思', '意思呀', '念什么', '读什么', '看不明白', '听不明白', '没看懂',
  ];
  expect(inputs.map((s) => [s, needsHelp(s)]))
    .toEqual(inputs.map((s) => [s, asksMethod(s) || OLD_NEEDS_HELP.test(s)]));
});

it('ASK: why keeps its existing answer, confirm, retry and math paths', { meta: { guards: ['R330.54'] } }, async () => {
  expect(shouldFetchNotes({ ...base, question: 'why', assessment: right })).toBe(false);
  expect(shouldFetchNotes({ ...base, question: 'why', assessment: { kind: 'confirm' } })).toBe(false);
  expect(shouldFetchNotes({ ...base, question: 'why', assessment: { kind: 'retry' } })).toBe(false);
  const math = { id: 'm', ...parseLesson(JSON.stringify({ subject: 'math', questions: [{ sentence: '1+1=', kind: 'other', answer: '2', options: [], meaning: '一加一等于几？', prompt: '等于几？', check: { kind: 'arith', expr: '1+1' } }] })) };
  let loads = 0;
  const d = { provider: fakeProvider([]), effort: 'off' as const, now: () => new Date(0), record() {} };
  expect(await askLesson(d, { lesson: math, turns: [] }, '为什么？', async () => { loads += 1; return ''; }, 1)).toEqual({ reply: '一加一等于几？' });
  expect(loads).toBe(0);
});

it('READ: brain/reading.ts imports ChosenNotes with a top-level import type', { meta: { guards: ['R330.55'] } }, () => {
  const src = readFileSync(new URL('./reading.ts', import.meta.url), 'utf8');
  expect(src).toMatch(/^import type \{ ChosenNotes \} from '\.\.\/memory\/notes';/m);
  expect(src).not.toContain("import('../memory/notes')");
});
