import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 round 8 review: only clear agreement confirms the pending letter; anything unclear saves nothing.
const lesson: KeyedLesson = { id: 'unclear', ...parseLesson(JSON.stringify({ subject: 'english', questions: ([['s o _ p', 'u', 'soup'],
  ['_ i g', 'p', 'pig'], ['a _ _ l e', 'pp', 'apple'], ['h _ _ s e', 'ou', 'house'],
  ['b _ _ k', 'oo', 'book'], ['r _ _ _ t', 'igh', 'right'], ['_e', 'b', 'be'], ['d _ g', 'o', 'dog'], ['c _ t', 'a', 'cat']] as const).map(([mask, key, word]) =>
  ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const session = (n: number, opener = '') => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = (answer: string) => kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]);
  if (opener) say(opener);
  return { say, check, saved };
};

/** What one reply, spoken or through the tool, saves at once and after a following "yes". */
const turns = async (n: number, opener: string, reply: string, tool: boolean) => {
  const s = session(n, opener);
  const from = s.saved.length;
  if (tool) await s.check(reply);
  else s.say(reply);
  const now = s.saved.slice(from);
  s.say('yes');
  return { now, later: s.saved.slice(from) };
};

it.each([[1, '', 'hi 老师，是 U。'], [1, '', 'hello 喵老师，U。'], [1, '', 'OK 是 U。'], [1, '', 'OK 是 soup。'], [2, 'bee', 'hi 老师，是 P。']] as const)(
  'F03 unclear: a right answer behind stray English is right: %i %s %s', { meta: { guards: ['R233.85'], cases: ['F03 unclear: a right answer behind stray English is right: 1  hi 老师，是 U。', 'F03 unclear: a right answer behind stray English is right: 1  hello 喵老师，U。', 'F03 unclear: a right answer behind stray English is right: 1  OK 是 U。', 'F03 unclear: a right answer behind stray English is right: 1  OK 是 soup。', 'F03 unclear: a right answer behind stray English is right: 2 bee hi 老师，是 P。'] } }, async (n, opener, reply) => {
    expect((await turns(n, opener, reply, false)).now.map((row) => row[1])).toEqual([true]);
  });

const QUESTIONS = ['什么是 B', '我哪有说 B', '是 B 吗？', '哪个是 B 呀？', '等等，B 长什么样？', 'B 吗', '是 B？'];

it.each(QUESTIONS)('F03 unclear: a question or protest about the open letter saves nothing at once: %s', { meta: { guards: ['R233.88'], cases: ['F03 unclear: a question or protest about the open letter saves nothing at once: 什么是 B', 'F03 unclear: a question or protest about the open letter saves nothing at once: 我哪有说 B', 'F03 unclear: a question or protest about the open letter saves nothing at once: 是 B 吗？', 'F03 unclear: a question or protest about the open letter saves nothing at once: 哪个是 B 呀？', 'F03 unclear: a question or protest about the open letter saves nothing at once: 等等，B 长什么样？', 'F03 unclear: a question or protest about the open letter saves nothing at once: B 吗', 'F03 unclear: a question or protest about the open letter saves nothing at once: 是 B？'] } }, async (reply) => {
  const got = [await turns(2, 'bee', reply, false), await turns(2, 'bee', reply, true)];
  expect(got.map((g) => g.now)).toEqual([[], []]);
});

const OTHER = [[2, 'bee', 'P，pig 的 P。'], [2, 'bee', 'pig 的 P'], [2, 'bee', 'I 觉得是 P。'], [2, 'bee', 'P for pig'],
  [3, 'bee bee', '两个 P。'], [4, 'a eye', 'I 觉得是 O U。']] as const;

it.each(OTHER)('F03 unclear: %i after %s, %s then yes saves no mistake', { meta: { guards: ['R233.89'], cases: ['F03 unclear: 2 after bee, P，pig 的 P。 then yes saves no mistake', 'F03 unclear: 2 after bee, pig 的 P then yes saves no mistake', 'F03 unclear: 2 after bee, I 觉得是 P。 then yes saves no mistake', 'F03 unclear: 2 after bee, P for pig then yes saves no mistake', 'F03 unclear: 3 after bee bee, 两个 P。 then yes saves no mistake', 'F03 unclear: 4 after a eye, I 觉得是 O U。 then yes saves no mistake'] } }, async (n, opener, reply) => {
  const s = session(n, opener);
  const spoke = s.say(reply);
  if (reply === 'P，pig 的 P。' || reply === 'pig 的 P') expect(spoke).toMatch(/right/i);
  else expect(spoke).toMatch(/^Tell me like this: the (?:first )?blank is Z\. (?:Which letter goes in the blank\?|What is the first missing letter\?)$/);
  s.say('yes');
  expect(s.saved.filter((row) => !row[1])).toEqual([]);
});

it('F03 unclear: "I 觉得是 O U。" never becomes the letters I, O, U', { meta: { guards: ['R233.90'] } }, () => {
  const s = session(4);
  expect(s.say('I 觉得是 O U。')).toBe('Tell me like this: the first blank is Z. What is the first missing letter?');
});

it.each(['um', 'hmm', '呃', '是 B 吗？'])('F03 unclear: %s keeps the open question', { meta: { guards: ['R233.91'], cases: ['F03 unclear: um keeps the open question', 'F03 unclear: hmm keeps the open question', 'F03 unclear: 呃 keeps the open question', 'F03 unclear: 是 B 吗？ keeps the open question'] } }, (reply) => {
  expect(session(2, 'bee').say(reply)).toBe('The blank is the letter "B". Right?');
});

it.each(['是 B', '对，B', '嗯 B', '应该是 B 吧', '我说的是字母 B', '老师，是 B 呀'])('F03 unclear: yes-word agreement confirms: %s', { meta: { guards: ['R233.92'], cases: ['F03 unclear: yes-word agreement confirms: 是 B', 'F03 unclear: yes-word agreement confirms: 对，B', 'F03 unclear: yes-word agreement confirms: 嗯 B', 'F03 unclear: yes-word agreement confirms: 应该是 B 吧', 'F03 unclear: yes-word agreement confirms: 我说的是字母 B', 'F03 unclear: yes-word agreement confirms: 老师，是 B 呀'] } }, async (reply) => {
  if (['应该是 B 吧', '我说的是字母 B'].includes(reply)) { expect((await turns(2, 'bee', reply, false)).now).toEqual([]); return; }
  expect((await turns(2, 'bee', reply, false)).now).toEqual([['b', false]]);
});

// Invariants. The open letter is always the wrong "b".
const PENDING = ['B', 'bee', 'b'];
const wrongAtOnce = async (replies: readonly string[]) => {
  const runs = replies.flatMap((reply) => [false, true].map(async (tool) => ({ reply, tool, ...await turns(2, 'bee', reply, tool) })));
  return (await Promise.all(runs)).filter((r) => r.now.some((row) => !row[1])).map((r) => `${r.reply}|${r.tool}`).slice(0, 20);
};

it('F03 unclear invariant: English words before Chinese never lose a right answer or save the open letter', { meta: { guards: ['R233.93'] } }, async () => {
  const heads = ['hi ', 'hello ', 'OK ', 'hi 老师，', 'hello 喵老师，'];
  const lost = await Promise.all(heads.flatMap((head) => ['是 P。', '是 p。', '是 pig。', '对，P。'].map(async (tail) =>
    ({ reply: head + tail, ...await turns(2, 'bee', head + tail, false) }))));
  expect(lost.filter((r) => !r.now.some((row) => row[1])).map((r) => r.reply)).toEqual([]);
  // Without the full stop the key does not accept the whole reply, here as on main: it must still save no mistake.
  expect(await wrongAtOnce(heads.flatMap((head) => ['是 P', '是 pig', '对，P'].map((tail) => head + tail)))).toEqual([]);
});

it('F03 unclear invariant: questions and protests about the open letter never save it at once', { meta: { guards: ['R233.94'] } }, async () => {
  const frames = [['什么是 ', ''], ['我没说 ', ''], ['谁说是 ', ''], ['', ' 是什么'], ['是 ', ' 吗'], ['', '？'], ['为什么是 ', ''], ['', ' 怎么写'], ['难道是 ', '']];
  expect(await wrongAtOnce(PENDING.flatMap((p) => frames.map(([a, b]) => a + p + b)))).toEqual([]);
});

it('F03 unclear invariant: arbitrary unlisted Chinese around the open letter never saves anything', { meta: { guards: ['R233.95'] } }, async () => {
  const chars = [...'天地人山水火木月云风花鸟鱼虫草树猫狗吃喝看听跑跳大小多少红蓝什么怎哪谁为何没别错不'];
  const word = (i: number) => chars[(i * 7) % chars.length]! + chars[(i * 13 + 3) % chars.length]!;
  const replies = Array.from({ length: 120 }, (_, i) => PENDING[i % 3]!).map((p, i) =>
    [`${word(i)}${p}`, `${p} ${word(i)}`, `${word(i)} ${p} ${word(i + 1)}`, `是${word(i)} ${p}`][i % 4]!);
  expect(await wrongAtOnce(replies)).toEqual([]);
});

it('F03 unclear invariant: an unclear reply naming another letter, then yes, saves no mistake', { meta: { guards: ['R233.96'] } }, async () => {
  const others = ['P', 'pea', 'D', 'pig', 'P pig'];
  const frames = [['', ' 的'], ['我觉得有个 ', ''], ['两个 ', ''], ['', ' for pig'], ['maybe ', ''], ['什么是 ', ''], ['', ' 吗？'], ['hmm like ', '']];
  const replies = others.flatMap((o) => frames.map(([a, b]) => a + o + b));
  const runs = replies.flatMap((reply) => [false, true].map(async (tool) => ({ reply, tool, ...await turns(2, 'bee', reply, tool) })));
  const bad = (await Promise.all(runs)).filter((r) => r.later.some((row) => !row[1] && row[0] === 'b'));
  expect(bad.map((r) => `${r.reply}|${r.tool}`).slice(0, 20)).toEqual([]);
});

it.each([['oh oh?'], ['oh oh 吗']])('F03 unclear: "%s" names other letters than the open ones, so yes saves no mistake', { meta: { guards: ['R233.97'], cases: ['F03 unclear: "oh oh?" names other letters than the open ones, so yes saves no mistake', 'F03 unclear: "oh oh 吗" names other letters than the open ones, so yes saves no mistake'] } }, (reply) => {
  const s = session(5, 'e e');
  s.say(reply);
  s.say('yes');
  expect(s.saved.filter((row) => !row[1])).toEqual([]);
});

it('F03 unclear: the blank\'s whole word is not framing, even when it is "right"', { meta: { guards: ['R233.98'] } }, () => {
  const s = session(6, 'e e e');
  expect(s.say('I mean right 吗？')).toBe('Tell me like this: the first blank is Z. What is the first missing letter?');
});

it('F03 unclear: the whole word "be" behind stray English is right, though "be" also names the letter B', { meta: { guards: ['R233.86'] } }, () => {
  const s = session(7);
  s.say('hi 老师，be。');
  expect(s.saved).toEqual([['be', true]]);
});

// Every entry of the closed agreeing list, the lead-ins a child uses for her own answer included.
const LISTED = ['是的', '是', '对的', '对', '嗯', '呃', '哦', '就是', '应该是', '我说的是', '我是说', '我说', '没错', '好的', '好', '字母',
  '填', '喵老师', '老师', '那个', '我觉得', '我觉得是', '我想是', '我选', '答案是', '应该填', '填的是', '这个是', '是字母'];

it('F03 listed: "呃 B。" is a hesitation beside B, so it asks and saves nothing', { meta: { guards: ['R233.105'] } }, async () => {
  expect((await turns(2, 'bee', '呃 B。', false)).now).toEqual([]);
});

it.each(LISTED.filter((lead) => lead !== '呃'))('F03 listed: "%s B。" confirms with a yes word and re-asks otherwise', { meta: { guards: ['R233.106'], cases: ['F03 listed: "是的 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "对的 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "对 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "嗯 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "哦 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "就是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "应该是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "我说的是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "我是说 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "我说 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "没错 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "好的 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "好 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "字母 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "填 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "喵老师 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "老师 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "那个 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "我觉得 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "我觉得是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "我想是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "我选 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "答案是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "应该填 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "填的是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "这个是 B。" confirms with a yes word and re-asks otherwise', 'F03 listed: "是字母 B。" confirms with a yes word and re-asks otherwise'] } }, async (lead) => {
  const noYes = ['哦', '就是', '应该是', '我说的是', '我是说', '我说', '字母', '填', '喵老师', '老师', '那个', '我觉得', '我觉得是', '我想是', '我选', '答案是', '应该填', '填的是', '这个是', '是字母'].includes(lead);
  expect((await turns(2, 'bee', `${lead} B。`, false)).now).toEqual(noYes ? [] : [['b', false]]);
  expect(await wrongAtOnce([`${lead} B 吗？`, `${lead} B？`])).toEqual([]);
});

it.each(['我觉得是 you', '答案是 you', '应该填 you'])('F03 listed: first turn %s asks about U', { meta: { guards: ['R233.107'], cases: ['F03 listed: first turn 我觉得是 you asks about U', 'F03 listed: first turn 答案是 you asks about U', 'F03 listed: first turn 应该填 you asks about U'] } }, (reply) => {
  const s = session(1);
  expect(s.say(reply)).toBe('The blank is the letter "U". Right?');
  s.say('yes');
  expect(s.saved).toEqual([['u', true]]);
});

it('F03 listed invariant: no two listed runs read as a question, a doubt, a refusal or a report', { meta: { guards: ['R233.108'] } }, async () => {
  const pairs = LISTED.flatMap((a) => LISTED.map((b) => a + b));
  expect(pairs.filter((run) => /不|吗|么|否|别|谁|哪|什|还|可能|好像|妈/.test(run))).toEqual([]);
  const doubts = ['是不是', '对不对', '好不好', '应该不是', '我觉得不是', '不是我选', '是否', '可能是', '好像是', '妈妈说是', '老师说是不是',
    '我觉得可能是', '答案是什么', '应该填什么', '这个是吗'];
  expect(await wrongAtOnce(doubts.map((run) => `${run} B`))).toEqual([]);
});

// O and A through every generator. [question, opener, the open letters, other letters she names]
const OPEN = [[8, 'bee', 'b', ['oh', 'O', 'A', 'P']], [9, 'bee', 'b', ['oh', 'O', 'P']], [5, 'bee bee', 'bb', ['oh', 'O', 'A']],
  [2, 'oh', 'o', ['A', 'P', 'bee']], [8, 'oh a', 'a', ['oh', 'P', 'bee']]] as const;
const AROUND = [['缺 ', ''], ['我们老师说 ', '。'], ['圆圆的那个 ', ''], ['两个 ', '。'], ['都是 ', ''], ['', '？'], ['是 ', ' 吗？'],
  ['会不会是 ', ''], ['how about ', ''], ['not ', ''], ['我没说 ', ''], ['um, ', ' 呀'], ['hmm like ', ''], ['yes, ', ' okay'], ['', ', okay.']];

const openCases = () => {
  const said = OPEN.flatMap(([n, opener, pending, others]) => others.map((other) => ({ n, opener, pending, other })));
  const replies = said.flatMap((row) => AROUND.map(([a, b]) => ({ ...row, reply: a + row.other + b })));
  // "oh, okay." and "yes, oh okay" agree to the open letter (letter-oh.test.ts).
  return replies.filter(({ reply }) => !/(?<![a-z])oh?, okay|(?<![a-z])oh? okay/i.test(reply))
    .flatMap((row) => [false, true].map((tool) => ({ ...row, tool })));
};

it('F03 unclear invariant: naming another letter, O and A included, then yes, never saves the open one', { meta: { guards: ['R233.99'] } }, async () => {
  const cases = openCases();
  const runs = await Promise.all(cases.map(async (c) => ({ c, ...await turns(c.n, c.opener, c.reply, c.tool) })));
  const bad = runs.filter(({ c, now, later }) => [...now, ...later].some(([answer, right]) => !right && answer === c.pending));
  expect(bad.map(({ c }) => `${c.n}|${c.opener}|${c.reply}|${c.tool}`).slice(0, 20)).toEqual([]);
});
