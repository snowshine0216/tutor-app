import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 round 4: in a missing-letters blank a phrase is never her answer, so no "yes" can save one.
const blank = (sentence: string, answer: string, accepted: string[] = []) =>
  ({ kind: 'fill', sentence, answer, accepted, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const lesson: KeyedLesson = { id: 'phrases', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  blank('Write the missing letter. s o _ p', 'u', ['soup']),
  blank('Write the missing letters. b _ _ k', 'oo'),
] })) };

const session = (n = 1) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) =>
    (await kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]))[0]!.output as Record<string, unknown>;
  return { say, check, saved };
};

const WHICH = 'Which letter is missing? Just tell me the letter.';
const SEEN = ['ok you', 'maybe you', 'yes, you', 'no, you', 'I choose you', 'I say you', 'it should be you', 'write you', 'not u',
  'thank you', 'I see', 'I do not know', 'let me think', 'come on', 'oh no', 'one more time', 'um, good', 'you are right',
  'I think thank you', 'the letter come on', '不是u', '不对 you'];

it.each(SEEN)('F03 phrase: %s asks which letter is missing and a later yes saves nothing', { meta: { guards: ['R233.38'], cases: [
  'F03 phrase: ok you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: maybe you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: yes, you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: no, you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: I choose you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: I say you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: it should be you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: write you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: not u asks which letter is missing and a later yes saves nothing',
  'F03 phrase: thank you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: I see asks which letter is missing and a later yes saves nothing',
  'F03 phrase: I do not know asks which letter is missing and a later yes saves nothing',
  'F03 phrase: let me think asks which letter is missing and a later yes saves nothing',
  'F03 phrase: come on asks which letter is missing and a later yes saves nothing',
  'F03 phrase: oh no asks which letter is missing and a later yes saves nothing',
  'F03 phrase: one more time asks which letter is missing and a later yes saves nothing',
  'F03 phrase: um, good asks which letter is missing and a later yes saves nothing',
  'F03 phrase: you are right asks which letter is missing and a later yes saves nothing',
  'F03 phrase: I think thank you asks which letter is missing and a later yes saves nothing',
  'F03 phrase: the letter come on asks which letter is missing and a later yes saves nothing',
  'F03 phrase: 不是u asks which letter is missing and a later yes saves nothing',
  'F03 phrase: 不对 you asks which letter is missing and a later yes saves nothing',
] } }, (reply) => {
  const s = session();
  const asksU = ['ok you', 'yes, you', 'no, you'].includes(reply);
  expect(s.say(reply)).toBe(asksU ? 'The blank is the letter "U". Right?' : WHICH);
  s.say('yes');
  expect(s.saved).toEqual(asksU ? [['u', true]] : []);
  if (!asksU) { s.say('u'); expect(s.saved).toEqual([['u', true]]); }
});

it.each(SEEN)('F03 phrase: check_answer(%s) saves nothing and a later yes saves nothing', { meta: { guards: ['R233.39'], cases: [
  'F03 phrase: check_answer(ok you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(maybe you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(yes, you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(no, you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(I choose you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(I say you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(it should be you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(write you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(not u) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(thank you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(I see) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(I do not know) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(let me think) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(come on) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(oh no) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(one more time) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(um, good) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(you are right) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(I think thank you) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(the letter come on) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(不是u) saves nothing and a later yes saves nothing',
  'F03 phrase: check_answer(不对 you) saves nothing and a later yes saves nothing',
] } }, async (answer) => {
  const s = session();
  expect(await s.check(answer)).toMatchObject({ checked: false });
  s.say('yes');
  expect(s.saved).toEqual(['ok you', 'yes, you', 'no, you'].includes(answer) ? [['u', true]] : []);
});

const WORDS = ['good', 'you', 'go', 'see', 'think', 'time', 'mom', 'done', '好', '不会'];
const SHAPES = [(w: string) => `ok ${w}`, (w: string) => `maybe ${w}`, (w: string) => `not ${w}`, (w: string) => `no, ${w}`,
  (w: string) => `yes, ${w}`, (w: string) => `I choose ${w}`, (w: string) => `${w} then`, (w: string) => `${w} or what`,
  (w: string) => `I think my ${w}`, (w: string) => `come on ${w}`, (w: string) => `不是 ${w}`, (w: string) => `${w} 下一题`];

it('F03 property: no generated phrase followed by yes stores a phrase or a mistake', { meta: { guards: ['R233.40'] } }, async () => {
  const phrases = WORDS.flatMap((word) => SHAPES.map((shape) => shape(word)));
  const bad = (saved: ReadonlyArray<[string, boolean]>) => saved.some(([answer, right]) => !right && /\s|\p{Script=Han}/u.test(answer));
  expect(phrases.filter((p) => { const s = session(); s.say(p); s.say('yes'); return bad(s.saved); })).toEqual([]);
  const tooled = await Promise.all(phrases.map(async (p) => {
    const s = session();
    await s.check(p);
    s.say('yes');
    return bad(s.saved) ? p : '';
  }));
  expect(tooled.filter(Boolean)).toEqual([]);
});

it.each(['I think it is u', 's o u p', 'soup please', 'it is soup'])('F03 phrase: the right answer in %s is still right', { meta: { guards: ['R233.41'], cases: [
  'F03 phrase: the right answer in I think it is u is still right',
  'F03 phrase: the right answer in s o u p is still right',
  'F03 phrase: the right answer in soup please is still right',
  'F03 phrase: the right answer in it is soup is still right',
] } }, (reply) => {
  const s = session();
  s.say(reply);
  expect(s.saved.map((row) => row[1])).toEqual([true]);
});

it('F03 phrase: competing guesses keep their own question', { meta: { guards: ['R233.42'] } }, () => {
  const s = session();
  expect(s.say('a or u')).toBe(WHICH);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it('F03 phrase: a blank for two letters asks for the letters', { meta: { guards: ['R233.43'] } }, () => {
  const s = session(2);
  expect(s.say('let me think')).toBe('Which letters are missing? Just tell me the letters.');
  expect(s.saved).toEqual([]);
});
