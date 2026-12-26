import { expect, it } from 'vitest';
import { transcript } from './letter-transcript';

const PIG = { sentence: 'It is a _ig.', answer: 'p', accepted: ['pig'], hasNext: true };
const HOUSE = { sentence: 'h _ _ s e', answer: 'ou', accepted: ['house'], hasNext: true };
const HELP = [
  '怎么填？', '选哪个？', '第一步是什么？', '帮帮我', '教教我', '用什么方法？', '给我提示', '选 b 还是 p',
  'which letter should I pick?', 'when do I use b?', 'what should I write?', 'how do I do it?', 'help me.',
] as const;
const STAY = ['p', 'b', 'is it p?', 'a or u', '填 b', 'I pick b', '什么是 b', 'how about P', 'no', 'yes', 'next', 'um', 'wait', 'banana'] as const;
const LINE1 = 'Tell me like this: the blank is Z. Which letter goes in the blank?';
const ASK_B = 'The blank is the letter "B". Right?';
const ASK_B_TOOL = '先确认她是不是想说字母（问：The blank is the letter "B". Right?），不要判错也不要说答案。';
const RIGHT_P = 'Great job, "p" is right! Shall we do the next one?';
const RIGHT_P_TOOL = '她答对了（“p”）。用一句简短的话具体夸她并说明为什么“p”是对的，再问她要不要做下一题（英语题问 “Shall we do the next one?”）。总共不超过两句。这是英语题：用简单的英语讲（最多两句短句），不要再问 “Do you understand?”；她说听不懂时再用中文。';
const SKIP_TOOL = '她不是在回答这道题，不要判错也不要泄露答案。';
const OFFER = '没关系，我们先做下一题，好吗？';
const P_SAVED = [{ n: 1, answer: 'p', right: true }];
const STAY_SPOKEN = [
  { said: 'p', kind: 'reply', text: RIGHT_P, saved: P_SAVED },
  { said: 'b', kind: 'reply', text: ASK_B, saved: [] },
  { said: 'is it p?', kind: 'reply', text: RIGHT_P, saved: P_SAVED },
  { said: 'a or u', kind: 'reply', text: LINE1, saved: [] },
  { said: '填 b', kind: 'reply', text: ASK_B, saved: [] },
  { said: 'I pick b', kind: 'reply', text: LINE1, saved: [] },
  { said: '什么是 b', kind: 'reply', text: LINE1, saved: [] },
  { said: 'how about P', kind: 'reply', text: LINE1, saved: [] },
  { said: 'no', kind: 'reply', text: LINE1, saved: [] },
  { said: 'yes', kind: 'reply', text: LINE1, saved: [] },
  { said: 'next', kind: 'advance', text: 'Question 2. It is a d _ g.', saved: [] },
  { said: 'um', kind: 'reply', text: LINE1, saved: [] },
  { said: 'wait', kind: 'reply', text: LINE1, saved: [] },
  { said: 'banana', kind: 'reply', text: LINE1, saved: [] },
];
const STAY_CHECK = [
  { said: 'p', text: RIGHT_P_TOOL, saved: P_SAVED },
  { said: 'b', text: ASK_B_TOOL, saved: [] },
  { said: 'is it p?', text: RIGHT_P_TOOL, saved: P_SAVED },
  { said: 'a or u', text: LINE1, saved: [] },
  { said: '填 b', text: ASK_B_TOOL, saved: [] },
  { said: 'I pick b', text: LINE1, saved: [] },
  { said: '什么是 b', text: LINE1, saved: [] },
  { said: 'how about P', text: LINE1, saved: [] },
  { said: 'no', text: LINE1, saved: [] },
  { said: 'yes', text: LINE1, saved: [] },
  { said: 'next', text: SKIP_TOOL, saved: [] },
  { said: 'um', text: LINE1, saved: [] },
  { said: 'wait', text: LINE1, saved: [] },
  { said: 'banana', text: LINE1, saved: [] },
];

const spokenStay = (said: string) => {
  const s = transcript(PIG);
  const out = s.say(said);
  return { said, kind: out.kind, text: out.text, saved: out.saved };
};
const checkStay = async (said: string) => {
  const t = transcript(PIG);
  const out = await t.check(said);
  return { said, text: out.text, saved: out.saved };
};
const spokenHelp = (said: string) => {
  const once = transcript(PIG);
  const first = once.say(said);
  const thrice = transcript(PIG);
  const kinds = [thrice.say(said), thrice.say(said), thrice.say(said)].map((turn) => turn.kind);
  return { said, kind: first.kind, saved: first.saved, kinds, saved3: thrice.saved(), offer: thrice.lines().includes(OFFER) };
};
const checkHelp = async (said: string) => {
  const t = transcript(PIG);
  const out = await t.check(said);
  return { said, asked: out.text.includes('提问'), saved: out.saved };
};
const reachOffer = (s: ReturnType<typeof transcript>) => {
  s.say('good');
  s.say('dog');
  s.say('bad');
};
const stayToday = async () => {
  const openYes = transcript(PIG); openYes.say('b');
  const openNo = transcript(PIG); openNo.say('b');
  const two = transcript(HOUSE);
  return {
    spoken: STAY.map(spokenStay), checked: await Promise.all(STAY.map(checkStay)),
    openYes: openYes.say('yes'), openNo: openNo.say('no'), two: [two.say('o'), two.say('u')], twoSaved: two.saved(),
  };
};
const helpInContext = () => {
  const open = transcript(PIG); open.say('b');
  const offered = transcript(PIG); reachOffer(offered);
  const mid = transcript(HOUSE); mid.say('o');
  const after = transcript(PIG); after.say('选哪个？');
  const later = after.say('p');
  return {
    open: { kind: open.say('帮帮我').kind, saved: open.saved() },
    offered: { kind: offered.say('help me.').kind, saved: offered.saved() },
    mid: { kind: mid.say('怎么填？').kind, saved: mid.saved() },
    later: { kind: later.kind, text: later.text, saved: after.saved() },
  };
};

it('VOICE: a help request on a missing-letter question continues and saves nothing', { meta: { guards: ['R342.1'] } }, () => {
  expect(HELP.map(spokenHelp)).toEqual(HELP.map((said) => (
    { said, kind: 'continue', saved: [], kinds: ['continue', 'continue', 'continue'], saved3: [], offer: false }
  )));
});

it('VOICE: a help request sent to check_answer on a missing-letter question is not an answer', { meta: { guards: ['R342.2'] } }, async () => {
  expect(await Promise.all(HELP.map(checkHelp))).toEqual(HELP.map((said) => ({ said, asked: true, saved: [] })));
});

it('VOICE: letter answers, hesitations and open yes or no stay as they are today', { meta: { guards: ['R342.3'] } }, async () => {
  expect(await stayToday()).toEqual({
    spoken: STAY_SPOKEN, checked: STAY_CHECK,
    openYes: { kind: 'reply', text: 'Not quite, "b" doesn\'t fit here—the right answer is "p". Shall we do the next one?', saved: [{ n: 1, answer: 'b', right: false }] },
    openNo: { kind: 'reply', text: 'Okay. Which letter goes in the blank?', saved: [] },
    two: [
      { kind: 'reply', text: 'And the second one?', saved: [] },
      { kind: 'reply', text: 'Great job, "ou" is right! Shall we do the next one?', saved: [{ n: 1, answer: 'ou', right: true }] },
    ],
    twoSaved: [{ n: 1, answer: 'ou', right: true }],
  });
});

it('VOICE: help still reaches the tutor with a letter open, a skip offer, or a half-filled blank', { meta: { guards: ['R342.4'] } }, () => {
  expect(helpInContext()).toEqual({
    open: { kind: 'continue', saved: [] },
    offered: { kind: 'continue', saved: [] },
    mid: { kind: 'continue', saved: [] },
    later: { kind: 'reply', text: RIGHT_P, saved: P_SAVED },
  });
});

it('VOICE: spelling why and the approved I do not know line stay, while why questions and I don\'t know reach the tutor', { meta: { guards: ['R342.5'] } }, () => {
  const amy = transcript({ sentence: 'I am A m _.', answer: 'y', accepted: ['Amy'], evidence: 'Amy' });
  const pig = transcript(PIG);
  const whyQ = transcript(PIG);
  const dont = transcript(PIG);
  expect({
    emWhy: amy.say('em why'), amySaved: amy.saved(),
    doNot: pig.say('I do not know'), pigSaved: pig.saved(),
    whyIs: whyQ.say('why is it p?'), whySaved: whyQ.saved(),
    dontKnow: dont.say("I don't know"), dontSaved: dont.saved(),
  }).toEqual({
    emWhy: { kind: 'reply', text: LINE1, saved: [] }, amySaved: [],
    doNot: { kind: 'reply', text: LINE1, saved: [] }, pigSaved: [],
    whyIs: { kind: 'continue', text: 'continue', saved: [] }, whySaved: [],
    dontKnow: { kind: 'continue', text: 'continue', saved: [] }, dontSaved: [],
  });
});
