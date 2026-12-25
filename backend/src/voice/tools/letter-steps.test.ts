import { describe, expect, it } from 'vitest';
import { transcript } from './letter-transcript';

const CAT = { sentence: 'It is a c _ t.', answer: 'a', accepted: ['cat'], hasNext: true };
const CAT_LAST = { sentence: 'It is a c _ t.', answer: 'a', accepted: ['cat'], hasNext: false };
const ZOO = { sentence: 'It is a z _ o.', answer: 'o', accepted: ['zoo'], hasNext: true };
const PIZZA = { sentence: 'It is a p i _ _ a.', answer: 'zz', accepted: ['pizza'], hasNext: true };
const SEE2 = { sentence: 'We s__ a cat.', answer: 'ee', accepted: ['see'], hasNext: true };

const LINE1_ONE = (ex = 'Z') => `Tell me like this: the blank is ${ex}. Which letter goes in the blank?`;
const LINE2_ONE = (ex = 'Z') => `可以这样说：空格里填 ${ex}。你觉得空格里填哪个字母？`;
const LINE1_AT = (en: string, ex = 'Z') => `Tell me like this: the ${en} blank is ${ex}. What is the ${en} missing letter?`;
const LINE2_AT = (zh: string, ex = 'Z') => `可以这样说：第${zh}个空格里填 ${ex}。你觉得第${zh}个空格里填哪个字母？`;
const OFFER_NEXT = '没关系，我们先做下一题，好吗？';
const OFFER_LAST = '没关系，我们先做到这里，好吗？';
const STOP_LINE = '好的，我们先到这里。想再试的时候告诉我。';
const ASK_ONE = (ch: string) => `The blank is the letter "${ch}". Right?`;
const WHICH_ONE = 'Which letter is missing? Just tell me the letter.';
const WHICH_MANY = 'Which letters are missing? Just tell me the letters.';

const reachOffer = (s: ReturnType<typeof transcript>) => {
  s.say('good');
  s.say('dog');
  s.say('bad');
};

describe('T112b part 2: unclear escalation (B5)', () => {
  it('escalates one-blank unclear replies, uses Q for zoo/pizza, and switches offer on last question', { meta: { guards: ['R310.10'] } }, () => {
    const [cat, last, zoo, pizza] = [transcript(CAT), transcript(CAT_LAST), transcript(ZOO), transcript(PIZZA)];
    expect([cat.say('good').text, cat.say('dog').text, cat.say('banana').text]).toEqual([LINE1_ONE('Z'), LINE2_ONE('Z'), OFFER_NEXT]);
    expect(cat.saved()).toEqual([]);
    expect([last.say('good').text, last.say('dog').text, last.say('banana').text]).toEqual([LINE1_ONE('Z'), LINE2_ONE('Z'), OFFER_LAST]);
    expect([zoo.say('good').text, zoo.say('dog').text]).toEqual([LINE1_ONE('Q'), LINE2_ONE('Q')]);
    expect([pizza.say('good').text, pizza.say('dog').text]).toEqual([LINE1_AT('first', 'Q'), LINE2_AT('一', 'Q')]);
  });

  it('counts yes/no/asking without open question as unclear, but keeps sounds and 3rd repeat unchanged', { meta: { guards: ['R310.11'] } }, () => {
    const [s, sea, rep] = [transcript(CAT), transcript(SEE2), transcript(CAT)];
    expect([s.say('yes').text, s.say('no').text, s.say('um').text]).toEqual([LINE1_ONE(), LINE2_ONE(), OFFER_NEXT]);
    expect([sea.say('sea').text, sea.say('good').text, sea.say('sea').text, sea.say('good').text])
      .toEqual([WHICH_MANY, LINE1_AT('first'), WHICH_MANY, LINE2_AT('一')]);
    expect([rep.say('good').text, rep.say('o').text, rep.say('o').text, rep.say('o').text, rep.say('good').text])
      .toEqual([LINE1_ONE(), ASK_ONE('O'), ASK_ONE('O'), WHICH_ONE, LINE1_ONE()]);
    expect([...s.saved(), ...sea.saved(), ...rep.saved()]).toEqual([]);
  });

  it('drops open letter on unclear, resets on clear reply, and handles every reply while offer is open', { meta: { guards: ['R310.12'] } }, () => {
    const [drop, reset] = [transcript(CAT), transcript(CAT)];
    expect([drop.say('o').text, drop.say('good').text, drop.say('yes').text]).toEqual([ASK_ONE('O'), LINE1_ONE(), LINE2_ONE()]);
    expect([reset.say('good').text, reset.say('o').text, reset.say('good').text]).toEqual([LINE1_ONE(), ASK_ONE('O'), LINE1_ONE()]);
    const [next, last] = [transcript(CAT), transcript(CAT_LAST)];
    reachOffer(next);
    expect([next.say('good').text, next.say('um').text, next.say('yes').kind, next.focus()]).toEqual([OFFER_NEXT, OFFER_NEXT, 'advance', 2]);
    reachOffer(last);
    expect([last.say('yes').text, last.say('yes').text]).toEqual([STOP_LINE, LINE1_ONE()]);
    const [dec, askOffer, right] = [transcript(CAT), transcript(CAT), transcript(CAT)];
    reachOffer(dec);
    expect([dec.say('no').text, dec.say('dog').text]).toEqual([LINE1_ONE(), LINE2_ONE()]);
    reachOffer(askOffer);
    expect([askOffer.say('um').text, askOffer.say('help').kind, askOffer.say('good').text]).toEqual([OFFER_NEXT, 'continue', LINE1_ONE()]);
    reachOffer(right);
    expect(right.say('a').text).toMatch(/great job/i);
    expect([...drop.saved(), ...next.saved(), ...last.saved()]).toEqual([]);
    expect(right.saved()).toEqual([{ n: 1, answer: 'a', right: true }]);
  });

  it('never triggers ASKED_NEXT, ASKED_RETRY or ASKED_UNDERSTAND through noteBotTurn', { meta: { guards: ['R310.13'] } }, () => {
    const lines = [
      LINE1_ONE('Z'), LINE2_ONE('Z'), OFFER_NEXT, OFFER_LAST, STOP_LINE,
      LINE1_AT('first', 'Z'), LINE2_AT('一', 'Z'), 'What is the first missing letter?', 'And the second one?', 'Okay. What is the first missing letter?',
    ];
    for (const line of lines) {
      const s = transcript(CAT);
      s.noteBotTurn(line);
      const out = s.say('yes');
      expect([out.kind, out.text, s.saved()], line).toEqual(['reply', LINE1_ONE('Z'), []]);
    }
  });

  it('handles Chinese and English yes/no replies only while the move-on offer is open and saves nothing', { meta: { guards: ['R310.23'] } }, () => {
    const yesReplies = ['可以', '可以吧', '行', '行啊', '没问题！', '下一题吧', '下一题呀', '下一题的', '下一题了。'];
    const noReplies = ['不好', '不行', '不行啊。', '再试一次', '我想再试一次！', 'I want to try again', 'i want to try again.'];
    const check = (spec: typeof CAT, offered: boolean, said: string, expected: unknown) => {
      const s = transcript(spec);
      if (offered) reachOffer(s);
      const got = s.say(said);
      expect([got.kind, got.text, s.focus(), s.saved()], `${offered}:${said}`).toEqual(expected);
    };
    yesReplies.forEach((said) => {
      const s = transcript(CAT); reachOffer(s);
      expect([s.say(said).kind, s.focus(), s.saved()], said).toEqual(['advance', 2, []]);
      check(CAT_LAST, true, said, ['reply', STOP_LINE, 1, []]);
    });
    noReplies.forEach((said) => check(CAT, true, said, ['reply', LINE1_ONE('Z'), 1, []]));
    ['可以', '行', '没问题', '不好', '不行', '再试一次', '我想再试一次', 'I want to try again']
      .forEach((said) => check(CAT, false, said, ['reply', LINE1_ONE('Z'), 1, []]));
    check(CAT, true, '可以吗？', ['reply', OFFER_NEXT, 1, []]);
  });

  const checkTailPair = (tail: string, p: string) => {
    const HOUSE = { sentence: 'It is a h _ _ s e.', answer: 'ou', accepted: ['house'], hasNext: true };
    const s = transcript(CAT);
    expect(s.say('o').text).toBe(ASK_ONE('O'));
    expect(s.say(`对，空格里填O，${tail}${p}`).saved, `${tail}${p}`).toEqual([]);
    expect(s.saved()).toEqual([]);
    const h = transcript(HOUSE);
    expect(h.say('a i').text).toBe('The blanks are the letters "A, I". Right?');
    expect(h.say(`yes, the first blank is A, the second blank is I, ${tail}${p}`).saved).toEqual([]);
    expect(h.saved()).toEqual([]);
  };

  it('re-asks instead of saving a mistake when a yes opening ends with a Chinese framing tail', { meta: { guards: ['R310.27'] } }, () => {
    for (const p of ['', '。', '？']) {
      for (const tail of ['可能吧', '吧', '我想', '应该是', '呀']) checkTailPair(tail, p);
    }
    for (const clear of ['对，空格里填O', 'yes, the blank is O', 'yes, the blank is O, please', '对，空格里填O，老师']) {
      const s = transcript(CAT);
      expect(s.say('o').text).toBe(ASK_ONE('O'));
      expect(s.say(clear).saved, clear).toEqual([{ n: 1, answer: 'o', right: false }]);
    }
  });
});
