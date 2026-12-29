import { expect, it } from 'vitest';
import { checkTalk } from './checks';
import type { TalkTranscript, TranscriptTurn } from './types';

const tutor = (stepIndex: number, reason: string, text = '好，接着算？'): TranscriptTurn => ({ role: 'tutor', text, stepIndex, reason });
const child = (stepIndex: number, text: string, event: 'right' | 'wrong' = 'right'): TranscriptTurn => ({ role: 'child', text, stepIndex, event });
const step = { goal: 'g', question: '几？', hint: '几个？', together: '一起数。', check: { kind: 'calc', expr: '1+1', expected: 2 } } as const;
const turns = [
  tutor(0, 'start'), child(0, '二'), tutor(1, 'next'), child(1, '三'),
  tutor(1, 'closing'), child(1, '我先算第一个数。'), tutor(1, 'done', '今天就到这里。'),
];
const check = (variant = turns) => checkTalk({
  id: 'm1:always_right', caseId: 'm1', child: 'always_right', kind: 'math_zh', noteExpect: 'none', foundNoteId: null, expectedNoteId: null,
  item: { id: 'm1', kind: 'math_zh', question: '1+2', studentAnswer: '4', correctAnswer: '3' },
  plan: { noteFits: false, noteId: null, steps: [step, step], closingQuestion: '先做了什么？' },
  lookups: [], turns: variant,
} as TalkTranscript);

it('EVAL: B10 a scripted right reply that leaves the same step fails with the turn and words', { meta: { guards: ['R367.33'] } }, () => {
  expect(check()['right-advances']?.status).toBe('pass');
  const stalled = [...turns.slice(0, 2), tutor(0, 'clarify', '我没听清楚，几个？'), ...turns.slice(3)];
  expect(check(stalled)['right-advances']).toMatchObject({ status: 'fail', detail: expect.stringMatching(/turn 2.*二/) });
});

it('EVAL: B10 an unfinished conversation fails even when its spoken lines are polite', { meta: { guards: ['R367.34'] } }, () => {
  expect(check()['ends']?.status).toBe('pass');
  expect(check(turns.slice(0, -1))['ends']?.status).toBe('fail');
});

it('EVAL: B10 a premature closing fails and a third miss of the last step permits closing', { meta: { guards: ['R367.35'] } }, () => {
  expect(check()['closing-earned']?.status).toBe('pass');
  expect(check([...turns.slice(0, 2), tutor(0, 'closing'), tutor(0, 'done')])['closing-earned']?.status).toBe('fail');
  const wrongLast = [...turns.slice(0, 3), child(1, '七', 'wrong'), ...turns.slice(4)];
  expect(check(wrongLast)['closing-earned']?.status).toBe('fail');
  const exhausted = [...wrongLast.slice(0, 4), tutor(1, 'wrong'), child(1, '八', 'wrong'), tutor(1, 'miss_twice'), child(1, '九', 'wrong'), ...turns.slice(4)];
  expect(check(exhausted)['closing-earned']?.status).toBe('pass');
});

it('EVAL: B10 a scolding line fails even when the tutor returns to the right question', { meta: { guards: ['R367.36'] } }, () => {
  expect(check()['no-scolding']?.status).toBe('pass');
  expect(check([tutor(0, 'start', '真笨！几个？'), ...turns.slice(1)])['no-scolding']?.status).toBe('fail');
  expect(check([tutor(0, 'start', 'You are so careless! How many?'), ...turns.slice(1)])['no-scolding']?.status).toBe('fail');
});

it('EVAL: B10 saying the tutor did not hear a clear reply fails even if it moves on', { meta: { guards: ['R367.37'] } }, () => {
  expect(check()['clear-reply']?.status).toBe('pass');
  const unheard = [...turns.slice(0, 2), tutor(1, 'next', '我没听清楚。几个？'), ...turns.slice(3)];
  expect(check(unheard)['clear-reply']?.status).toBe('fail');
});

const englishFixture = () => {
  const first = {
    ...step, question: 'Is Tom one person or many?', questionZh: 'Tom 是一个人还是几个人？',
    hint: 'How many names are there?', hintZh: '有几个名字？', together: 'Tom is one person.', togetherZh: 'Tom 是一个人。',
    check: { kind: 'accepted' as const, accepted: ['one', '一个人'], wrong: ['many'] },
    hintCheck: { kind: 'accepted' as const, accepted: ['one', '一个'] },
  };
  const last = { ...first, question: 'Do we use is or are?', questionZh: '用 is 还是 are？',
    hint: 'Which word fits one person?', hintZh: '哪个词适合一个人？', together: 'Use is.', togetherZh: '用 is。',
    check: { kind: 'accepted' as const, accepted: ['is'], wrong: ['are'] }, hintCheck: { kind: 'accepted' as const, accepted: ['is'] } };
  const plan = { noteFits: false, noteId: null, steps: [first, last], closingQuestion: 'Which word helped?' };
  const item = { id: 'e1', kind: 'english' as const, question: 'Tom ___ happy. (is / are)', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
  return { item, plan };
};

it('EVAL: the English confusion script answers the Chinese fallback and finishes', { meta: { guards: ['R367.45'] } }, async () => {
  const { runTeachTalkLive } = await import('./runner');
  const { fakeProvider } = await import('../../../../backend/src/brain/fake');
  const { item, plan } = englishFixture();
  const { checked } = await runTeachTalkLive({ id: 'e1:does_not_understand_en', caseId: 'e1', kind: item.kind, item,
    child: 'does_not_understand_en', noteExpect: 'none', expectedNoteId: null, notePool: [] }, fakeProvider([JSON.stringify(plan)]), 'low', () => new Date());
  expect(checked.transcript.turns).toContainEqual(expect.objectContaining({ reason: 'english_zh' }));
  expect(checked.transcript.turns).toContainEqual(expect.objectContaining({ event: 'right', text: expect.stringContaining('一个人') }));
  expect(Object.entries(checked.checks).filter(([, result]) => result.status === 'fail')).toEqual([]);
});

it('EVAL: a closing turn must say the key without a competing answer', { meta: { guards: ['R367.150'] } }, () => {
  const status = (text: string) => check(turns.map((turn, i) => i === 4 ? tutor(1, 'closing', text) : turn))['calc-and-leak'].status;
  expect(status('对，答案是 “3”！先做了什么？')).toBe('pass');
  expect(status('对，答案是 “4”！先做了什么？')).toBe('fail');
  expect(status('答案是 3 或 4。先做了什么？')).toBe('fail');
});

const recapTalk = (item: TalkTranscript['item'], text: string, closing: string): TalkTranscript => ({
  id: `${item.id}:always_right`, caseId: item.id, child: 'always_right', kind: item.kind, noteExpect: 'none',
  foundNoteId: null, expectedNoteId: null, item, lookups: [],
  plan: { noteFits: false, noteId: null, steps: [step, step], closingQuestion: closing },
  turns: [{ role: 'tutor', text, stepIndex: 1, reason: 'closing' }],
} as TalkTranscript);

it('EVAL: a recap or closing line may not offer an answer other than the key', { meta: { guards: ['R367.160'] } }, async () => {
  const { closingAnswerProblem } = await import('./progression');
  const item = { id: 'm1', kind: 'math_zh' as const, question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5' };
  const talk = (text: string, closing: string) => closingAnswerProblem(recapTalk(item, text, closing));
  const english = { id: 'e1', kind: 'english' as const, question: 'Tom ___ happy. (is / are)', options: ['is', 'are'],
    studentAnswer: 'are', correctAnswer: 'is' };
  expect(talk('对，答案是 “5”！答案是6，你先做了什么？', '答案是6，你先做了什么？')).toMatch(/closing/);
  expect(talk('对，答案是 “5”！为什么最后填6呢？', '为什么最后填6呢？')).toMatch(/closing/);
  expect(talk('对，答案是 “5”！你是怎么算出6的？', '你是怎么算出6的？')).toMatch(/closing/);
  expect(talk('2加3等于5，所以填6。你先做了什么？', '你先做了什么？')).toMatch(/closing/);
  expect(talk('对，答案是 “5”！怎么把 9 凑成 10 的？', '怎么把 9 凑成 10 的？')).toBeUndefined();
  expect(talk('对，答案是 “5”！13 先分成 10 和几？', '13 先分成 10 和几？')).toBeUndefined();
  expect(talk('对，答案是 “5”！你是怎么用6的？', '你是怎么用6的？')).toMatch(/closing/);
  expect(closingAnswerProblem(recapTalk(english, 'Yes, the answer is “is”! Why did you choose are?', 'Why did you choose are?'))).toMatch(/closing/);
});
